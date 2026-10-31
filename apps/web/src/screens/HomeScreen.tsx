import { ArrowRightIcon, HistoryIcon, MicIcon } from '../components/icons';
import { formatSessionDate } from '../app/navigation';
import { useConversationList } from '../hooks/useConversationList';

type HomeScreenProps = {
  username: string;
  onStartPractice: () => void;
  onOpenSession: (id: string) => void;
};

export function HomeScreen({ username, onStartPractice, onOpenSession }: HomeScreenProps) {
  const { items, state, reload } = useConversationList();

  return (
    <div className="screen">
      <section className="screen-heading">
        <p className="eyebrow">Buổi luyện nói</p>
        <h1>Chào, {username}.</h1>
        <p className="lede">Sẵn sàng cho một buổi luyện nói ngắn?</p>
      </section>

      <section className="hero-card" aria-labelledby="hero-title">
        <span className="pill pill-on-dark">Bắt đầu tại đây</span>
        <h2 id="hero-title">Luyện nói tiếng Anh</h2>
        <p>
          Ghi âm hoặc nhập câu trả lời. AI trả lời bằng văn bản, và bạn có thể nghe lại
          câu trả lời bằng giọng nói.
        </p>
        <button type="button" className="button button-on-dark button-wide" onClick={onStartPractice}>
          <MicIcon />
          Bắt đầu luyện nói
        </button>
      </section>

      <section className="section" aria-labelledby="recent-title">
        <div className="section-heading">
          <h2 id="recent-title">Buổi gần đây</h2>
          {state === 'ready' && items.length > 0 && <span className="meta">{items.length} buổi</span>}
        </div>

        {state === 'loading' && <p className="muted" role="status">Đang tải buổi luyện…</p>}

        {state === 'error' && (
          <div className="empty-state">
            <p>Không tải được danh sách buổi luyện.</p>
            <button type="button" className="button button-secondary" onClick={reload}>Thử lại</button>
          </div>
        )}

        {state === 'ready' && items.length === 0 && (
          <div className="empty-state">
            <HistoryIcon className="empty-icon" />
            <p>Chưa có buổi luyện nào. Buổi đầu tiên chỉ mất vài phút.</p>
            <button type="button" className="button button-secondary" onClick={onStartPractice}>
              Bắt đầu buổi đầu tiên
            </button>
          </div>
        )}

        {state === 'ready' && items.length > 0 && (
          <ul className="session-list">
            {items.slice(0, 3).map((item, index) => (
              <li key={item.id} className="session-card">
                <span className="session-icon" aria-hidden="true"><HistoryIcon /></span>
                <span className="session-copy">
                  <span className="session-title">Buổi {items.length - index}</span>
                  <span className="meta">{formatSessionDate(item.createdAt)}</span>
                </span>
                <button type="button" className="button button-ghost button-compact" onClick={() => onOpenSession(item.id)}>
                  Mở
                  <ArrowRightIcon />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
