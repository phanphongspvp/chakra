import { useEffect, useRef, useState } from 'react';
import { sessionResponseSchema, type SessionResponse } from '@companion/shared';
import { AuthError, authRequest, currentSession } from '../lib/auth';
import { isOnline } from '../lib/network';
import { useI18n } from '../i18n/useI18n';
import type { TranslationKey } from '../i18n/dictionary';

export type SessionController = {
  session: SessionResponse | null;
  checking: boolean;
  busy: boolean;
  message: string;
  logoutFailed: boolean;
  login: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  /** Cập nhật tùy chọn đã lưu thành công để các màn hình khác thấy ngay, không gọi API lại. */
  setAutoDifficulty: (value: boolean) => void;
};

/**
 * Giữ toàn bộ trạng thái đăng nhập ở một chỗ để app shell dùng chung giữa
 * các màn hình. Hành vi giữ nguyên lớp xác thực hiện có (CHAKRA-10).
 *
 * `checking` chỉ dùng cho lần kiểm tra đầu tiên. Các lần kiểm tra lại khi
 * quay lại tab (`focus`/`visibilitychange`) giữ nguyên phiên và màn hình
 * đang mở, tránh unmount màn hình và mất nội dung người học đang nhập/ghi âm.
 */
export function useSession(): SessionController {
  const [session, setSession] = useState<SessionResponse | null>(null);
  const [checking, setChecking] = useState(true);
  const [busy, setBusy] = useState(false);
  const [messageKey, setMessageKey] = useState<TranslationKey | null>(null);
  const [logoutFailed, setLogoutFailed] = useState(false);
  const { t } = useI18n();
  const generation = useRef(0);
  const authPending = useRef(false);
  const refreshPending = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    // Bỏ qua nếu đang có thao tác đăng nhập/đăng xuất hoặc một lần kiểm tra
    // khác đang chờ: `focus` và `visibilitychange` thường bắn cùng lúc.
    const refresh = () => {
      if (authPending.current || refreshPending.current) return;
      refreshPending.current = true;
      const current = ++generation.current;
      void currentSession(controller.signal).then((value) => {
        if (!controller.signal.aborted && generation.current === current) {
          setSession(value);
          setMessageKey(null);
        }
      }).catch((error: unknown) => {
        if (!controller.signal.aborted && generation.current === current) {
          setSession(null);
          if (error instanceof AuthError && error.status === 401) {
            setMessageKey(null);
          } else {
            setMessageKey(isOnline() ? 'auth.connectError' : 'auth.offline');
          }
        }
      }).finally(() => {
        refreshPending.current = false;
        if (!controller.signal.aborted && generation.current === current) setChecking(false);
      });
    };
    const onVisible = () => { if (document.visibilityState === 'visible') refresh(); };
    refresh();
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      controller.abort();
      generation.current++;
      // StrictMode chạy cleanup rồi gắn lại effect: phải nhả cờ để lần kiểm tra
      // thứ hai không bị bỏ qua và màn hình không kẹt ở trạng thái đang kiểm tra.
      refreshPending.current = false;
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  useEffect(() => {
    if (!session) return;
    const timer = window.setTimeout(() => {
      generation.current++;
      setSession(null);
      setMessageKey('auth.sessionExpired');
    }, Math.max(0, Date.parse(session.expiresAt) - Date.now()));
    return () => window.clearTimeout(timer);
  }, [session]);

  async function login(username: string, password: string) {
    authPending.current = true;
    const current = ++generation.current;
    setBusy(true);
    setLogoutFailed(false);
    setMessageKey(null);
    const body = JSON.stringify({ username, password });
    try {
      const response = await authRequest('login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
      const value = sessionResponseSchema.parse(await response.json());
      if (generation.current === current) setSession(value);
    } catch (error) {
      if (generation.current === current) {
        if (!isOnline()) {
          setMessageKey('auth.offline');
        } else if (error instanceof AuthError && error.status === 429) {
          setMessageKey('auth.tooManyAttempts');
        } else {
          setMessageKey('auth.loginFailed');
        }
      }
    } finally {
      authPending.current = false;
      setBusy(false);
    }
  }

  async function logout() {
    authPending.current = true;
    generation.current++;
    setSession(null);
    setBusy(true);
    setMessageKey(null);
    try {
      await authRequest('logout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      setLogoutFailed(false);
    } catch (error) {
      if (!(error instanceof AuthError && error.status === 401)) {
        setLogoutFailed(true);
        setMessageKey('auth.logoutUnconfirmed');
      }
    } finally {
      authPending.current = false;
      setBusy(false);
    }
  }

  return {
    session,
    checking,
    busy,
    message: messageKey ? t(messageKey) : '',
    logoutFailed,
    login,
    logout,
    setAutoDifficulty(value: boolean) {
      setSession((current) => current ? { ...current, user: { ...current.user, autoDifficulty: value } } : current);
    },
  };
}
