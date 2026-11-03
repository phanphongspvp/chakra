import { ConversationPanel } from './ConversationPanel';

type PracticeScreenProps = {
  initialConversationId: string | null;
  /** Chủ đề gợi ý hôm nay, dùng khi người học tạo buổi mới từ màn hình này. */
  newSessionTopicId: string;
};

export function PracticeScreen({ initialConversationId, newSessionTopicId }: PracticeScreenProps) {
  return (
    <div className="screen">
      <ConversationPanel initialConversationId={initialConversationId} newSessionTopicId={newSessionTopicId} />
    </div>
  );
}
