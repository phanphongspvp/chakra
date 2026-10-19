import { useEffect, useState } from 'react';
import { fetchHealth } from './health';
import { AccountPanel } from './AccountPanel';

type ApiState = 'loading' | 'ready' | 'unavailable';

const statusLabels: Record<ApiState, string> = {
  loading: 'Checking API…',
  ready: 'API connected',
  unavailable: 'API unavailable',
};

export function App() {
  const [apiState, setApiState] = useState<ApiState>('loading');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const timeout = window.setTimeout(() => controller.abort(), 5_000);

    void fetchHealth(controller.signal)
      .then(() => {
        if (active) setApiState('ready');
      })
      .catch(() => {
        if (active) setApiState('unavailable');
      })
      .finally(() => window.clearTimeout(timeout));

    return () => {
      active = false;
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [attempt]);

  return (
    <main className="shell">
      <header className="brand">
        <span className="brand-mark" aria-hidden="true">a</span>
        <span>Speaking companion</span>
      </header>

      <section className="intro" aria-labelledby="page-title">
        <p className="eyebrow">A little practice. A little more confidence.</p>
        <h1 id="page-title">AI Speaking Companion</h1>
        <p className="description">
          A space to practice English, one conversation at a time.
          We’re building the foundation for your speaking companion.
        </p>

        <AccountPanel />

        <section className="status-card" aria-labelledby="status-title">
          <div className="status-heading">
            <span className={`status-dot ${apiState}`} aria-hidden="true" />
            <h2 id="status-title">Local development</h2>
          </div>
          <p className="status-message" role="status" aria-live="polite">{statusLabels[apiState]}</p>
          <p className="status-detail">
            {apiState === 'ready'
              ? 'The web app and API are communicating successfully.'
              : apiState === 'unavailable'
                ? 'We couldn’t reach a healthy API. Check that the API is running, then try again.'
                : 'Connecting to the local health endpoint.'}
          </p>
          <button
            type="button"
            disabled={apiState === 'loading'}
            onClick={() => {
              setApiState('loading');
              setAttempt((value) => value + 1);
            }}
          >
            {apiState === 'loading' ? 'Checking…' : 'Check again'}
          </button>
        </section>
      </section>

      <footer>Foundation preview · M1-001</footer>
    </main>
  );
}
