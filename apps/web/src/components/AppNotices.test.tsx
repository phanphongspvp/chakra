import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider';
import { AppNotices } from './AppNotices';

function renderNotices(overrides: Partial<Parameters<typeof AppNotices>[0]> = {}) {
  const onReload = vi.fn();
  render(
    <I18nProvider>
      <AppNotices online updateAvailable={false} onReload={onReload} {...overrides} />
    </I18nProvider>,
  );
  return { onReload };
}

describe('thông báo toàn ứng dụng', () => {
  it('báo ngoại tuyến bằng nội dung nêu rõ dữ liệu cũ vẫn đọc được', () => {
    renderNotices({ online: false });

    const status = screen.getByRole('status');
    expect(status.textContent).toBe(
      'Bạn đang ngoại tuyến. Hội thoại và dữ liệu đã tải vẫn đọc được, nhưng cần mạng để ghi âm và gửi câu trả lời.',
    );
  });

  it('báo bản mới và cho tải lại', () => {
    const { onReload } = renderNotices({ online: true, updateAvailable: true });

    expect(screen.getByText('Có bản mới của ứng dụng.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Tải lại' }));
    expect(onReload).toHaveBeenCalledTimes(1);
  });

  it('không hiện gì khi đang online và không có bản mới', () => {
    renderNotices({ online: true, updateAvailable: false });

    expect(screen.queryByRole('status')).toBeNull();
  });

  it('màn Luyện tập tự báo ngoại tuyến nên tắt thông báo chung, vẫn giữ báo bản mới', () => {
    const { rerender } = render(
      <I18nProvider><AppNotices online={false} showOffline={false} updateAvailable={false} onReload={vi.fn()} /></I18nProvider>,
    );
    expect(screen.queryByRole('status')).toBeNull();

    rerender(<I18nProvider><AppNotices online={false} showOffline={false} updateAvailable onReload={vi.fn()} /></I18nProvider>);
    expect(screen.getByText('Có bản mới của ứng dụng.')).toBeTruthy();
    expect(screen.queryByText(/Bạn đang ngoại tuyến/)).toBeNull();
  });
});
