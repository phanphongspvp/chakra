import { useEffect, useState } from 'react';
import { fetchHealth } from '../lib/health';

export type ApiState = 'loading' | 'ready' | 'unavailable';

export type ApiHealthController = {
  state: ApiState;
  checkAgain: () => void;
};

/** Kiểm tra `/api/health` một lần khi tải và khi người dùng bấm kiểm tra lại. */
export function useApiHealth(): ApiHealthController {
  const [state, setState] = useState<ApiState>('loading');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const timeout = window.setTimeout(() => controller.abort(), 5_000);

    void fetchHealth(controller.signal)
      .then(() => {
        if (active) setState('ready');
      })
      .catch(() => {
        if (active) setState('unavailable');
      })
      .finally(() => window.clearTimeout(timeout));

    return () => {
      active = false;
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [attempt]);

  return {
    state,
    checkAgain: () => {
      setState('loading');
      setAttempt((value) => value + 1);
    },
  };
}
