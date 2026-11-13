import { useEffect, useRef, useState } from 'react';
import { ConversationRequestError, speakConversationTurn, speakFeedbackExample } from '../lib/conversations';
import { readAudioPeaks } from '../lib/audio-peaks';
import { isOnline } from '../lib/network';
import { useI18n } from '../i18n/useI18n';
import type { TranslationKey } from '../i18n/dictionary';
import type { SpeechError, SpeechMeta, SpeechState } from '../components/ConversationTranscript';

// Khóa riêng cho câu ví dụ của nhận xét; mã lượt luôn là UUID nên không trùng.
export const FEEDBACK_SPEECH_KEY = 'feedback';

function fetchSpeechAudio(conversationId: string, key: string, signal: AbortSignal) {
  return key === FEEDBACK_SPEECH_KEY
    ? speakFeedbackExample(conversationId, signal)
    : speakConversationTurn(conversationId, key, signal);
}

const SPEECH_ERRORS: Record<number, TranslationKey> = {
  401: 'speechError.unauthorized',
  409: 'speechError.conflict',
  410: 'speechError.gone',
  429: 'speechError.quota',
  502: 'speechError.provider',
};

/**
 * Tải và phát giọng nói của từng lượt AI (và câu ví dụ của nhận xét) bằng file WAV thật từ backend.
 * Chỉ tạo TTS sau khi người dùng bấm Phát; đổi buổi thì bỏ âm thanh cũ.
 */
export function useSpeechPlayback(conversationId: string | null) {
  const { t } = useI18n();
  const [speech, setSpeech] = useState<SpeechState>(null);
  const [speechError, setSpeechError] = useState<SpeechError>(null);
  const [speechMeta, setSpeechMeta] = useState<Record<string, SpeechMeta>>({});
  const [speechProgress, setSpeechProgress] = useState(0);
  const speechUrls = useRef(new Map<string, string>());
  const controller = useRef<AbortController | null>(null);
  const playingTurn = useRef<string | null>(null);
  const player = useRef<HTMLAudioElement | null>(null);
  const previousId = useRef<string | null | undefined>(undefined);

  // Chỉ gọi pause() khi đã gán nguồn: tránh lỗi "not implemented" ở môi trường kiểm thử.
  function stopPlayer() {
    const audio = player.current;
    if (audio?.src) audio.pause();
  }

  function clearSpeech() {
    controller.current?.abort();
    stopPlayer();
    for (const url of speechUrls.current.values()) URL.revokeObjectURL(url);
    speechUrls.current.clear();
    playingTurn.current = null;
    setSpeech(null);
    setSpeechError(null);
    setSpeechMeta({});
    setSpeechProgress(0);
  }

  // Chỉ bỏ âm thanh đã tải khi thật sự chuyển sang buổi khác. Lần đầu mở buổi (null → id)
  // không có âm thanh cũ, và không được hủy yêu cầu TTS vừa bắt đầu trong cùng nhịp.
  useEffect(() => {
    if (previousId.current === conversationId) return;
    if (previousId.current) clearSpeech();
    previousId.current = conversationId;
  }, [conversationId]);

  useEffect(() => () => {
    controller.current?.abort();
    stopPlayer();
    for (const url of speechUrls.current.values()) URL.revokeObjectURL(url);
    speechUrls.current.clear();
  }, []);

  function speechLabel(turnId: string) {
    if (speech?.turnId === turnId) {
      if (speech.state === 'loading') return t('practice.speechLoading');
      if (speech.state === 'playing') return t('practice.speechStop');
    }
    return speechUrls.current.has(turnId) ? t('practice.speechReplay') : t('practice.speechPlay');
  }

  function saveDuration(turnId: string, duration: number) {
    setSpeechMeta((current) => current[turnId]?.duration != null
      ? current
      : { ...current, [turnId]: { duration, peaks: current[turnId]?.peaks ?? null } });
  }

  async function startPlayback(turnId: string, url: string) {
    const audio = player.current;
    if (!audio) return;
    playingTurn.current = turnId;
    setSpeechProgress(0);
    audio.src = url;
    try {
      await audio.play();
      setSpeech({ turnId, state: 'playing' });
    } catch {
      // Trình duyệt chặn phát (ví dụ chưa có thao tác người dùng): câu trả lời văn bản vẫn còn nguyên.
      playingTurn.current = null;
      setSpeech(null);
      setSpeechError({ turnId, key: 'speechError.playbackBlocked' });
    }
  }

  async function playSpeech(turnId: string) {
    setSpeechError(null);
    if (speech?.turnId === turnId) {
      if (speech.state === 'playing') { stopPlayer(); setSpeech(null); setSpeechProgress(0); playingTurn.current = null; return; }
      if (speech.state === 'loading') return;
    } else {
      stopPlayer();
      playingTurn.current = null;
      setSpeech(null);
      setSpeechProgress(0);
    }
    // Đã tải trong phiên này: phát lại ngay, không gọi máy chủ.
    const cached = speechUrls.current.get(turnId);
    if (cached) { await startPlayback(turnId, cached); return; }
    if (!conversationId) return;
    controller.current?.abort();
    const request = new AbortController();
    controller.current = request;
    setSpeech({ turnId, state: 'loading' });
    try {
      const audio = await fetchSpeechAudio(conversationId, turnId, request.signal);
      if (request.signal.aborted) return;
      const url = URL.createObjectURL(audio);
      speechUrls.current.set(turnId, url);
      // Đọc thời lượng/biên độ thật; lỗi giải mã chỉ làm hiện thanh tiến trình đơn giản.
      void readAudioPeaks(audio).then((peaks) => {
        if (peaks && !request.signal.aborted) {
          setSpeechMeta((current) => ({ ...current, [turnId]: { duration: peaks.duration, peaks: peaks.peaks } }));
        }
      });
      await startPlayback(turnId, url);
    } catch (error) {
      if (request.signal.aborted) return;
      playingTurn.current = null;
      setSpeech(null);
      const status = error instanceof ConversationRequestError ? error.status : 0;
      const key = !isOnline() ? 'speechError.offline' : SPEECH_ERRORS[status] ?? 'speechError.generic';
      setSpeechError({ turnId, key });
    } finally {
      if (controller.current === request) controller.current = null;
    }
  }

  function onPlayerTimeUpdate() {
    const audio = player.current;
    if (!audio || !Number.isFinite(audio.duration) || audio.duration <= 0) return;
    setSpeechProgress(Math.min(1, audio.currentTime / audio.duration));
  }

  function onPlayerMetadata() {
    const audio = player.current;
    const turnId = playingTurn.current;
    if (!audio || !turnId || !Number.isFinite(audio.duration) || audio.duration <= 0) return;
    saveDuration(turnId, audio.duration);
  }

  function onPlayerEnded() {
    playingTurn.current = null;
    setSpeech(null);
    setSpeechProgress(0);
  }

  function onPlayerError() {
    if (speech) setSpeechError({ turnId: speech.turnId, key: 'speechError.playFailed' });
    playingTurn.current = null;
    setSpeech(null);
    setSpeechProgress(0);
  }

  return {
    player, speech, speechError, speechMeta, speechProgress, speechLabel, playSpeech,
    onPlayerTimeUpdate, onPlayerMetadata, onPlayerEnded, onPlayerError,
  };
}
