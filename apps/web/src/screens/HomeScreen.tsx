import { ArrowRightIcon, HistoryIcon, MicIcon } from '../components/icons';
import { useConversationList } from '../hooks/useConversationList';
import { useI18n } from '../i18n/useI18n';

type HomeScreenProps = {
  username: string;
  onStartPractice: () => void;
  onOpenSession: (id: string) => void;
};

export function HomeScreen({ username, onStartPractice, onOpenSession }: HomeScreenProps) {
  const { t, formatDate } = useI18n();
  const { items, state, reload } = useConversationList();

  return (
    <div className="screen">
      <section className="screen-heading">
        <p className="eyebrow">{t('home.eyebrow')}</p>
        <h1>{t('home.greeting', { name: username })}</h1>
        <p className="lede">{t('home.lede')}</p>
      </section>

      <section className="hero-card" aria-labelledby="hero-title">
        <span className="pill pill-on-dark">{t('home.heroPill')}</span>
        <h2 id="hero-title">{t('home.heroTitle')}</h2>
        <p>{t('home.heroBody')}</p>
        <button type="button" className="button button-on-dark button-wide" onClick={onStartPractice}>
          <MicIcon />
          {t('home.start')}
        </button>
      </section>

      <section className="section" aria-labelledby="recent-title">
        <div className="section-heading">
          <h2 id="recent-title">{t('home.recent')}</h2>
          {state === 'ready' && items.length > 0 && (
            <span className="meta">
              {t(items.length === 1 ? 'session.countOne' : 'session.countMany', { count: items.length })}
            </span>
          )}
        </div>

        {state === 'loading' && <p className="muted" role="status">{t('home.loading')}</p>}

        {state === 'error' && (
          <div className="empty-state">
            <p>{t('home.loadError')}</p>
            <button type="button" className="button button-secondary" onClick={reload}>{t('common.retry')}</button>
          </div>
        )}

        {state === 'ready' && items.length === 0 && (
          <div className="empty-state">
            <HistoryIcon className="empty-icon" />
            <p>{t('home.empty')}</p>
            <button type="button" className="button button-secondary" onClick={onStartPractice}>
              {t('home.emptyAction')}
            </button>
          </div>
        )}

        {state === 'ready' && items.length > 0 && (
          <ul className="session-list">
            {items.slice(0, 3).map((item, index) => (
              <li key={item.id} className="session-card">
                <span className="session-icon" aria-hidden="true"><HistoryIcon /></span>
                <span className="session-copy">
                  <span className="session-title">{t('session.number', { number: items.length - index })}</span>
                  <span className="meta">{formatDate(item.createdAt)}</span>
                </span>
                <button type="button" className="button button-ghost button-compact" onClick={() => onOpenSession(item.id)}>
                  {t('home.open')}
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
