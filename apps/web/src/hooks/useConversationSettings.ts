import { useState, type Dispatch, type SetStateAction } from 'react';
import {
  defaultConversationDifficulty, type Conversation, type ConversationDifficulty, type ConversationListItem, type SendTurn,
} from '@companion/shared';
import type { TranslationKey } from '../i18n/dictionary';
import { ConversationRequestError, setConversationDifficulty } from '../lib/conversations';
import { isOnline } from '../lib/network';
import { useConversationTopic } from './useConversationTopic';

type ConversationSession = ConversationListItem & { number: number };

type Args = {
  conversation: Conversation | null;
  signal: AbortSignal | null;
  setConversation: Dispatch<SetStateAction<Conversation | null>>;
  setSessions: Dispatch<SetStateAction<ConversationSession[]>>;
  setPending: Dispatch<SetStateAction<SendTurn | null>>;
  setInput: Dispatch<SetStateAction<string>>;
  setMessageKey: (key: TranslationKey | null) => void;
};

/**
 * Đổi độ khó của buổi đang mở (blueprint 3.3). Chỉ cập nhật một cột ở server nên không tạo lượt,
 * không sửa bản chép lời và không gọi LLM/TTS; mức mới áp dụng cho lượt AI kế tiếp.
 */
export function useConversationDifficulty({
  conversation, signal, setConversation, setSessions, setPending, setInput, setMessageKey,
}: Args) {
  const [saving, setSaving] = useState(false);

  function change(next: ConversationDifficulty) {
    if (!conversation || conversation.endedAt || conversation.difficulty === next || saving || !signal) return;
    const sessionId = conversation.id;
    setSaving(true);
    setMessageKey(null);
    void setConversationDifficulty(sessionId, next, signal).then((saved) => {
      if (signal.aborted) return;
      setConversation((current) => current && current.id === sessionId ? { ...current, difficulty: saved.difficulty } : current);
      setSessions((current) => current.map((item) => item.id === sessionId ? { ...item, difficulty: saved.difficulty } : item));
    }).catch((error: unknown) => {
      if (signal.aborted) return;
      if (error instanceof ConversationRequestError && error.status === 401) {
        setConversation(null); setSessions([]); setPending(null); setInput('');
        setMessageKey('auth.sessionExpired');
      } else if (error instanceof ConversationRequestError && error.status === 409) {
        setMessageKey('practice.difficultyEnded');
      } else {
        setMessageKey(isOnline() ? 'practice.difficultySaveFailed' : 'practice.offline');
      }
    }).finally(() => { setSaving(false); });
  }

  return {
    saving, change,
    value: conversation?.difficulty ?? defaultConversationDifficulty,
  };
}

/** Hai lựa chọn cấu hình của buổi đang mở; cùng đầu vào và chỉ áp dụng cho lượt AI kế tiếp. */
export function useConversationSettings(args: Args) {
  return { difficulty: useConversationDifficulty(args), topic: useConversationTopic(args) };
}
