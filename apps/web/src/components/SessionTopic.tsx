import { topicById } from '@companion/shared';
import { useI18n } from '../i18n/useI18n';

type SessionTopicProps = {
  topicId: string | null;
  /** Tiêu đề lưu lúc tạo buổi; dùng khi danh sách chủ đề hiện tại không còn mã này. */
  topicTitle: string | null;
};

/**
 * Tên chủ đề của một buổi. Ưu tiên tiêu đề đã lưu để lịch sử vẫn đúng sau khi
 * danh sách chủ đề đổi; buổi cũ không có chủ đề vẫn hiển thị được.
 */
export function SessionTopic({ topicId, topicTitle }: SessionTopicProps) {
  const { t } = useI18n();
  const title = topicTitle ?? topicById(topicId)?.title;
  return <span className="meta" lang={title ? 'en' : undefined}>{title ?? t('session.noTopic')}</span>;
}
