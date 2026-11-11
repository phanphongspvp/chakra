import { hintsByTopicId, type Conversation } from '@companion/shared';
import { ConversationHints } from './ConversationHints';
import { SessionNote } from './SessionNote';

type PracticeSideProps = {
  conversation: Conversation | null;
  onNoteChange: (note: Conversation['note']) => void;
};

/**
 * Cột phụ của bố cục desktop: gợi ý tĩnh và ghi chú luôn mở. Không gọi AI/TTS
 * khi mở cột này; ghi chú vẫn đi qua API của dự án như bảng nổi trên mobile.
 */
export function PracticeSide({ conversation, onNoteChange }: PracticeSideProps) {
  if (!conversation) return null;
  const hints = hintsByTopicId(conversation.topic);
  return (
    <aside className="practice-side">
      <ConversationHints key={`${conversation.id}-hints`} hints={hints} variant="panel" />
      <SessionNote key={`${conversation.id}-note`} conversationId={conversation.id} note={conversation.note}
        onChange={onNoteChange} variant="panel" />
    </aside>
  );
}
