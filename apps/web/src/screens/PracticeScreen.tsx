import { ConversationPanel } from './ConversationPanel';

type PracticeScreenProps = {
  initialConversationId: string | null;
  /** Số thứ tự buổi được mở từ Trang chủ/Lịch sử; null khi mở buổi gần nhất. */
  initialSessionNumber: number | null;
  /** Chủ đề gợi ý hôm nay; `null` khi chưa tải xong hoặc tải lỗi. */
  newSessionTopicId: string | null;
};

export function PracticeScreen({ initialConversationId, initialSessionNumber, newSessionTopicId }: PracticeScreenProps) {
  return (
    <div className="screen practice-screen">
      <ConversationPanel initialConversationId={initialConversationId} initialSessionNumber={initialSessionNumber}
        newSessionTopicId={newSessionTopicId} />
    </div>
  );
}
