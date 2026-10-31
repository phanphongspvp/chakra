import { ArrowRightIcon, HistoryIcon, MicIcon } from '../components/icons';
import { formatSessionDate } from '../app/navigation';
import { useConversationList } from '../hooks/useConversationList';

type HistoryScreenProps = {
  onOpenSession: (id: string) => void;
  onStartPractice: () => void;
};

export function HistoryScreen({ onOpenSession, onStartPractice }: HistoryScreenProps) {
  const { items, state, reload } = useConversationList();

  return (
    <div className="screen">
      <section className="screen-heading">
        <p className="eyebrow">Lịch sử</p>
        <h1>Buổi luyện đã qua</h1>
        <p className="lede">Mở lại buổi cũ để đọc hội thoại và nghe câu trả lời.</p>
      </section>

      {state === 'loading' && <p className="muted" role="status">Đang tải lịch sử…</p>}

      {state === 'error' && (
        <div className="empty-state">
          <p>Không tải được lịch sử luyện tập.</p>
          <button type="button" className="button button-secondary" onClick={reload}>Thử lại</button>
        </div>
      )}

      {state === 'ready' && items.length === 0 && (
        <div className="empty-state empty-state-large">
          <span className="empty-icon-wrap" aria-hidden="true"><HistoryIcon /></span>
          <h2>Chưa có buổi luyện nào</h2>
          <p>Bắt đầu buổi đầu tiên để lịch sử của bạn có nội dung.</p>
          <button type="button" className="button button-primary" onClick={onStartPractice}>
            <MicIcon />
            Bắt đầu luyện nói
          </button>
        </div>
      )}

      {state === 'ready' && items.length > 0 && (
        <>
          <p className="meta" role="status">{items.length} buổi luyện</p>
          <ol className="history-list" aria-label="Các buổi luyện đã qua">
            {items.map((item, index) => (
              <li key={item.id} className="history-card">
                <div className="history-card-head">
                  <span className="session-icon" aria-hidden="true"><HistoryIcon /></span>
                  <span className="session-copy">
                    <span className="session-title">Buổi {items.length - index}</span>
                    <span className="meta">{formatSessionDate(item.createdAt)}</span>
                  </span>
                </div>
                <button type="button" className="button button-secondary button-wide" onClick={() => onOpenSession(item.id)}>
                  Mở buổi luyện
                  <ArrowRightIcon />
                </button>
              </li>
            ))}
          </ol>
        </>
      )}
    </div>
  );
}
