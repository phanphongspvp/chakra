import { ConversationPanel } from './ConversationPanel';

type PracticeScreenProps = {
  initialConversationId: string | null;
  /** Chủ đề gợi ý hôm nay; `null` khi chưa tải xong hoặc tải lỗi. */
  newSessionTopicId: string | null;
};

export function PracticeScreen({ initialConversationId, newSessionTopicId }: PracticeScreenProps) {
  return (
    <div className="screen">
      <ConversationPanel initialConversationId={initialConversationId} newSessionTopicId={newSessionTopicId} />
    </div>
  );
}
