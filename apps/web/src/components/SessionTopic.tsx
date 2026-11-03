import { topicById } from '@companion/shared';
import { useI18n } from '../i18n/useI18n';

/**
 * Tên chủ đề của một buổi. Buổi cũ không có chủ đề hoặc chủ đề không còn trong
 * danh sách hiện tại vẫn hiển thị được mà không gây lỗi.
 */
export function SessionTopic({ topicId }: { topicId: string | null }) {
  const { t } = useI18n();
  const topic = topicById(topicId);
  return <span className="meta" lang={topic ? 'en' : undefined}>{topic?.title ?? t('session.noTopic')}</span>;
}
