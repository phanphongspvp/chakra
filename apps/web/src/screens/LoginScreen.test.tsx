import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { LoginScreen } from './LoginScreen';

const setup = (overrides: Partial<Parameters<typeof LoginScreen>[0]> = {}) => {
  const onLogin = vi.fn().mockResolvedValue(undefined);
  const onRetryLogout = vi.fn().mockResolvedValue(undefined);
  render(<LoginScreen busy={false} message="" logoutFailed={false} onLogin={onLogin} onRetryLogout={onRetryLogout} {...overrides} />);
  return { onLogin, onRetryLogout };
};

describe('màn hình đăng nhập', () => {
  it('gửi tài khoản, xóa mật khẩu ngay và giữ tên tài khoản', async () => {
    const { onLogin } = setup();
    fireEvent.change(screen.getByLabelText('Tên tài khoản'), { target: { value: 'learner_a' } });
    fireEvent.change(screen.getByLabelText('Mật khẩu'), { target: { value: 'fake-testing-password-only-123' } });

    fireEvent.click(screen.getByRole('button', { name: 'Đăng nhập' }));

    expect(onLogin).toHaveBeenCalledWith('learner_a', 'fake-testing-password-only-123');
    expect((screen.getByLabelText('Mật khẩu') as HTMLInputElement).value).toBe('');
    expect((screen.getByLabelText('Tên tài khoản') as HTMLInputElement).value).toBe('learner_a');
  });

  it('hiển thị lỗi trong banner phía trên form và vô hiệu hóa nút khi đang xử lý', () => {
    setup({ busy: true, message: 'Tên đăng nhập hoặc mật khẩu chưa đúng. Hãy kiểm tra và thử lại.' });

    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('Không đăng nhập được.');
    expect(alert.textContent).toContain('Tên đăng nhập hoặc mật khẩu chưa đúng.');

    const form = screen.getByRole('button', { name: 'Đang xử lý…' }).closest('form');
    expect(form).toBeTruthy();
    expect(alert.compareDocumentPosition(form as Node) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Đang xử lý…' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('cho thử đăng xuất lại khi lần trước chưa xác nhận', () => {
    const { onRetryLogout } = setup({ logoutFailed: true, message: 'Chưa xác nhận đăng xuất trên máy chủ.' });

    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('Chưa đăng xuất được.');
    expect(alert.textContent).toContain('Chưa xác nhận');
    fireEvent.click(within(alert).getByRole('button', { name: 'Thử đăng xuất lại' }));
    expect(onRetryLogout).toHaveBeenCalledTimes(1);
  });

  it('hiện và ẩn mật khẩu bằng nút biểu tượng có nhãn rõ ràng', () => {
    setup();
    const input = screen.getByLabelText('Mật khẩu') as HTMLInputElement;
    expect(input.type).toBe('password');

    const show = screen.getByRole('button', { name: 'Hiện mật khẩu' });
    expect(show.textContent).toBe('');
    fireEvent.click(show);
    expect(input.type).toBe('text');
    expect(screen.getByRole('button', { name: 'Ẩn mật khẩu' }).getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(screen.getByRole('button', { name: 'Ẩn mật khẩu' }));
    expect(input.type).toBe('password');
  });

  it('gộp ghi chú tài khoản và quên mật khẩu, bỏ khối hỗ trợ trùng lặp', () => {
    setup();

    expect(screen.getByText('Luyện nói tiếng Anh, từng chút một.')).toBeTruthy();
    expect(screen.getByText('Mỗi buổi vài phút, nói hay gõ đều được.')).toBeTruthy();
    expect(screen.getByText(/Tài khoản do chủ hệ thống cấp/)).toBeTruthy();
    expect(screen.getByText(/Quên mật khẩu\?/)).toBeTruthy();
    expect(screen.queryByText('Cần hỗ trợ đăng nhập?')).toBeNull();
    expect(screen.queryByText('Luyện nói mỗi ngày')).toBeNull();
    expect(screen.queryByRole('button', { name: /quên mật khẩu/i })).toBeNull();
  });

  it('hiện tiêu đề Đăng nhập trên header kèm nút đổi ngôn ngữ', () => {
    setup();

    const header = screen.getByRole('banner');
    expect(within(header).getByText('Đăng nhập')).toBeTruthy();
    expect(within(header).getByRole('button', { name: 'Chuyển sang tiếng Anh - en' })).toBeTruthy();
  });
});
