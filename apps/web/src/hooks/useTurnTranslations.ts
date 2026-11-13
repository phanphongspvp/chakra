import { useEffect, useRef, useState } from 'react';
import type { Conversation } from '@companion/shared';
import { ConversationRequestError, translateConversationTurn } from '../lib/conversations';
import { isOnline } from '../lib/network';
import type { TranslationKey } from '../i18n/dictionary';

export type TurnTranslation = {
  status: 'idle' | 'loading' | 'done' | 'failed' | 'unknown' | 'error';
  /** Bản dịch đang hiện dưới câu AI; mặc định ẩn cho tới khi người học bấm. */
  visible: boolean;
  text: string | null;
  errorKey: TranslationKey | null;
};

const idle: TurnTranslation = { status: 'idle', visible: false, text: null, errorKey: null };

// Lỗi theo mã HTTP của endpoint dịch; mã khác dùng thông báo chung.
const ERROR_KEYS: Record<number, TranslationKey> = {
  409: 'translationError.busy',
  429: 'translationError.quota',
};

function errorKeyFor(status: number): TranslationKey {
  if (!isOnline()) return 'translationError.offline';
  return ERROR_KEYS[status] ?? 'translationError.generic';
}

type LocalState = { conversationId: string | null; entries: Record<string, TurnTranslation> };

// Bản dịch theo từng lượt AI: chỉ gọi backend khi người học bấm Dịch, dùng lại bản đã lưu từ máy chủ.
// Kết quả "chưa xác định" chỉ hiện thông báo và không cho thử lại để tránh phí hai lần.
export function useTurnTranslations(conversation: Conversation | null) {
  // Trạng thái cục bộ gắn với mã buổi: đổi buổi thì đọc như rỗng, không cần xóa bằng effect
  // (tránh đua với thao tác bấm Dịch ngay sau khi buổi vừa tải xong).
  const [state, setState] = useState<LocalState>({ conversationId: null, entries: {} });
  const conversationId = conversation?.id ?? null;
  const requests = useRef(new Map<string, AbortController>());
  const previousId = useRef<string | null | undefined>(undefined);
  // Buổi đang hiển thị ở lần render mới nhất; chặn kết quả cũ ghi đè sau khi đã đổi buổi.
  const latestId = useRef<string | null>(conversationId);
  latestId.current = conversationId;

  useEffect(() => {
    const previous = previousId.current;
    previousId.current = conversationId;
    // Lần đầu mở buổi (null → mã buổi) không có yêu cầu cũ để hủy; chỉ hủy khi thật sự đổi buổi,
    // tránh đua với thao tác bấm Dịch ngay sau khi buổi vừa tải xong.
    if (previous == null || previous === conversationId) return;
    for (const controller of requests.current.values()) controller.abort();
    requests.current.clear();
  }, [conversationId]);

  useEffect(() => () => {
    for (const controller of requests.current.values()) controller.abort();
    requests.current.clear();
  }, []);

  // Bản dịch đã lưu trong chi tiết buổi: không gọi máy chủ khi mở lại.
  const stored = new Map<string, string>();
  for (const turn of conversation?.turns ?? []) if (turn.translation) stored.set(turn.turnId, turn.translation);
  const entries = state.conversationId === conversationId ? state.entries : {};

  function translationFor(turnId: string): TurnTranslation {
    const current = entries[turnId];
    if (current) return current;
    const text = stored.get(turnId);
    return text ? { status: 'done', visible: false, text, errorKey: null } : idle;
  }

  function update(sessionId: string, turnId: string, value: TurnTranslation) {
    if (latestId.current !== sessionId) return;
    setState((current) => current.conversationId === sessionId
      ? { conversationId: sessionId, entries: { ...current.entries, [turnId]: value } }
      : { conversationId: sessionId, entries: { [turnId]: value } });
  }

  async function load(turnId: string) {
    if (!conversationId || requests.current.has(turnId)) return;
    const controller = new AbortController();
    const sessionId = conversationId;
    requests.current.set(turnId, controller);
    update(sessionId, turnId, { status: 'loading', visible: false, text: null, errorKey: null });
    try {
      const result = await translateConversationTurn(sessionId, turnId, controller.signal);
      if (controller.signal.aborted) return;
      if (result.status === 'done') {
        update(sessionId, turnId, { status: 'done', visible: true, text: result.translation, errorKey: null });
      } else if (result.status === 'failed') {
        update(sessionId, turnId, { status: 'failed', visible: false, text: null, errorKey: 'translationError.failed' });
      } else {
        // Chưa xác định: không tự thử lại và không hiện nút thử lại.
        update(sessionId, turnId, { status: 'unknown', visible: false, text: null, errorKey: 'translationError.unknown' });
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      update(sessionId, turnId, {
        status: 'error', visible: false, text: null,
        errorKey: errorKeyFor(error instanceof ConversationRequestError ? error.status : 0),
      });
    } finally {
      requests.current.delete(turnId);
    }
  }

  function toggleTranslation(turnId: string) {
    const current = translationFor(turnId);
    if (current.status === 'loading' || current.status === 'unknown') return;
    if (current.status === 'done' && current.text && conversationId) {
      update(conversationId, turnId, { status: 'done', visible: !current.visible, text: current.text, errorKey: null });
      return;
    }
    void load(turnId);
  }

  return { translationFor, toggleTranslation };
}
