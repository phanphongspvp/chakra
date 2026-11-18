import { useState, type Dispatch, type SetStateAction } from 'react';
import type { Conversation, ConversationListItem, SendTurn } from '@companion/shared';
import type { TranslationKey } from '../i18n/dictionary';
import { ConversationRequestError, setConversationTopic } from '../lib/conversations';
import { isOnline } from '../lib/network';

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
 * Đổi chủ đề của buổi đang mở (CHAKRA-133). Chỉ cập nhật hai cột ở server nên không tạo lượt,
 * không sửa bản chép lời/ghi chú và không gọi LLM/TTS; chủ đề mới áp dụng cho lượt AI kế tiếp.
 */
export function useConversationTopic({
  conversation, signal, setConversation, setSessions, setPending, setInput, setMessageKey,
}: Args) {
  const [saving, setSaving] = useState(false);

  function change(next: string) {
    if (!conversation || conversation.endedAt || conversation.topic === next || saving || !signal) return;
    const sessionId = conversation.id;
    setSaving(true);
    setMessageKey(null);
    void setConversationTopic(sessionId, next, signal).then((saved) => {
      if (signal.aborted) return;
      setConversation((current) => current && current.id === sessionId
        ? { ...current, topic: saved.topic, topicTitle: saved.topicTitle }
        : current);
      setSessions((current) => current.map((item) => item.id === sessionId
        ? { ...item, topic: saved.topic, topicTitle: saved.topicTitle }
        : item));
    }).catch((error: unknown) => {
      if (signal.aborted) return;
      if (error instanceof ConversationRequestError && error.status === 401) {
        setConversation(null); setSessions([]); setPending(null); setInput('');
        setMessageKey('auth.sessionExpired');
      } else if (error instanceof ConversationRequestError && error.status === 409) {
        setMessageKey('practice.topicChangeEnded');
      } else {
        setMessageKey(isOnline() ? 'practice.topicChangeSaveFailed' : 'practice.offline');
      }
    }).finally(() => { setSaving(false); });
  }

  return { saving, change };
}
