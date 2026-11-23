import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { I18nProvider } from './I18nProvider';
import { useI18n } from './useI18n';
import { languageStorageKey } from './dictionary';
import { LoginScreen } from '../screens/LoginScreen';
import { useSession } from '../hooks/useSession';

const noop = async () => {};

function renderLogin() {
  return render(
    <I18nProvider>
      <LoginScreen busy={false} message="" logoutFailed={false} onLogin={noop}
        onRegister={async () => 'accepted'} onResend={async () => 'accepted'}
        onVerify={async () => ({ outcome: 'ok', token: 'a'.repeat(64) })} onComplete={async () => 'ok'} onRetryLogout={noop} />
    </I18nProvider>,
  );
}

function DateProbe() {
  const { formatDate, formatDay, setLanguage } = useI18n();
  return (
    <>
      <span data-testid="date">{formatDate('2026-10-21T00:00:00.000Z')}</span>
      <span data-testid="day">{formatDay('2026-10-21T00:00:00.000Z')}</span>
      <button type="button" onClick={() => setLanguage('en')}>change</button>
    </>
  );
}

describe('i18n song ngữ', () => {
  it('mặc định tiếng Việt, chuyển sang tiếng Anh và ghi nhớ lựa chọn', async () => {
    const first = renderLogin();

    expect(screen.getByText('Luyện nói tiếng Anh, từng chút một.')).toBeTruthy();
    expect(document.documentElement.lang).toBe('vi');

    fireEvent.click(screen.getByRole('button', { name: 'Chuyển sang tiếng Anh - en' }));

    expect(await screen.findByText('Speak English, a little at a time.')).toBeTruthy();
    expect(screen.getByLabelText('Email or username')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Switch to Vietnamese - vi' })).toBeTruthy();
    expect(document.documentElement.lang).toBe('en');
    expect(window.localStorage.getItem(languageStorageKey)).toBe('en');

    first.unmount();
    renderLogin();
    expect(await screen.findByText('Speak English, a little at a time.')).toBeTruthy();
    expect(document.documentElement.lang).toBe('en');
  });

  it('vẫn dùng tiếng Việt khi trình duyệt chặn đọc localStorage', () => {
    const getItem = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    try {
      renderLogin();
      expect(screen.getByText('Luyện nói tiếng Anh, từng chút một.')).toBeTruthy();
      expect(document.documentElement.lang).toBe('vi');
    } finally {
      getItem.mockRestore();
    }
  });

  it('vẫn chuyển ngôn ngữ trong phiên khi không lưu được lựa chọn', async () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    try {
      renderLogin();
      fireEvent.click(screen.getByRole('button', { name: 'Chuyển sang tiếng Anh - en' }));
      expect(await screen.findByText('Speak English, a little at a time.')).toBeTruthy();
      expect(document.documentElement.lang).toBe('en');
    } finally {
      setItem.mockRestore();
    }
  });

  it('bỏ qua giá trị ngôn ngữ không hợp lệ và quay về tiếng Việt', () => {
    window.localStorage.setItem(languageStorageKey, 'fr');
    renderLogin();

    expect(screen.getByText('Luyện nói tiếng Anh, từng chút một.')).toBeTruthy();
    expect(document.documentElement.lang).toBe('vi');
  });

  it('định dạng ngày theo ngôn ngữ đang chọn', () => {
    render(
      <I18nProvider>
        <DateProbe />
      </I18nProvider>,
    );
    const date = screen.getByTestId('date');
    expect(date.textContent).toContain('thg 10');
    const day = screen.getByTestId('day');
    expect(day.textContent).toBe('21 thg 10');

    fireEvent.click(screen.getByRole('button', { name: 'change' }));

    expect(date.textContent).toContain('Oct');
    expect(day.textContent).toBe('Oct 21');
  });

  it('dịch thông báo lỗi đăng nhập theo ngôn ngữ đã chọn', async () => {
    window.localStorage.setItem(languageStorageKey, 'en');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(new Response('{}', { status: 401 }))
      .mockResolvedValueOnce(new Response('{}', { status: 503 })));
    const wrapper = ({ children }: { children: ReactNode }) => <I18nProvider>{children}</I18nProvider>;
    const { result } = renderHook(() => useSession(), { wrapper });
    await waitFor(() => expect(result.current.checking).toBe(false));

    await act(async () => { await result.current.login('learner_a', 'fake-testing-password-only-123'); });

    expect(result.current.message).toBe('The username or password is incorrect. Check them and try again.');
  });
});
