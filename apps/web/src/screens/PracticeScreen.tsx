import type { ConversationDurationMinutes } from '@companion/shared';
import { ConversationPanel } from './ConversationPanel';

type PracticeScreenProps = {
  initialConversationId: string | null;
  /** Số thứ tự buổi được mở từ Trang chủ/Lịch sử; null khi mở buổi gần nhất. */
  initialSessionNumber: number | null;
  /** Chủ đề gợi ý hôm nay; `null` khi chưa tải xong hoặc tải lỗi. */
  newSessionTopicId: string | null;
  /** Thời lượng đã chọn ở Trang chủ, dùng cho nút tạo buổi mới tại màn Luyện tập. */
  newSessionDurationMinutes: ConversationDurationMinutes;
  /** Người đang đăng nhập, dùng cho mốc đã chúc trên trình duyệt. */
  userId: string;
  /** Tùy chọn tự điều chỉnh độ khó đã lưu của người dùng. */
  autoDifficulty: boolean;
  onAutoDifficultyChange: (value: boolean) => void;
};

export function PracticeScreen({
  initialConversationId, initialSessionNumber, newSessionTopicId, newSessionDurationMinutes, userId,
  autoDifficulty, onAutoDifficultyChange,
}: PracticeScreenProps) {
  return (
    <div className="screen practice-screen">
      <ConversationPanel initialConversationId={initialConversationId} initialSessionNumber={initialSessionNumber}
        newSessionTopicId={newSessionTopicId} newSessionDurationMinutes={newSessionDurationMinutes} userId={userId}
        autoDifficulty={autoDifficulty} onAutoDifficultyChange={onAutoDifficultyChange} />
    </div>
  );
}
