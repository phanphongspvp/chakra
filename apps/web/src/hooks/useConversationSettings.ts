import { useState, type Dispatch, type SetStateAction } from 'react';
import {
  defaultConversationLevel, type Conversation, type ConversationLevel, type ConversationListItem, type SendTurn,
} from '@companion/shared';
import type { TranslationKey } from '../i18n/dictionary';
import { ConversationRequestError, setConversationLevel } from '../lib/conversations';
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
 * Đổi mức CEFR của buổi đang mở (blueprint 3.3, CHAKRA-149). Chỉ cập nhật một cột ở server
 * nên không tạo lượt, không sửa bản chép lời và không gọi LLM/TTS; mức mới áp dụng cho lượt
 * AI kế tiếp. Mức thuộc buổi, không lưu lên tài khoản và không ảnh hưởng buổi khác.
 */
export function useConversationLevel({
  conversation, signal, setConversation, setSessions, setPending, setInput, setMessageKey,
}: Args) {
  const [saving, setSaving] = useState(false);

  function change(next: ConversationLevel) {
    if (!conversation || conversation.endedAt || conversation.level === next || saving || !signal) return;
    const sessionId = conversation.id;
    setSaving(true);
    setMessageKey(null);
    void setConversationLevel(sessionId, next, signal).then((saved) => {
      if (signal.aborted) return;
      setConversation((current) => current && current.id === sessionId ? { ...current, level: saved.level } : current);
      setSessions((current) => current.map((item) => item.id === sessionId ? { ...item, level: saved.level } : item));
    }).catch((error: unknown) => {
      if (signal.aborted) return;
      if (error instanceof ConversationRequestError && error.status === 401) {
        setConversation(null); setSessions([]); setPending(null); setInput('');
        setMessageKey('auth.sessionExpired');
      } else if (error instanceof ConversationRequestError && error.status === 409) {
        setMessageKey('practice.levelEnded');
      } else {
        setMessageKey(isOnline() ? 'practice.levelSaveFailed' : 'practice.offline');
      }
    }).finally(() => { setSaving(false); });
  }

  return {
    saving, change,
    value: conversation?.level ?? defaultConversationLevel,
  };
}

/** Hai lựa chọn cấu hình của buổi đang mở; cùng đầu vào và chỉ áp dụng cho lượt AI kế tiếp. */
export function useConversationSettings(args: Args) {
  return { level: useConversationLevel(args), topic: useConversationTopic(args) };
}
