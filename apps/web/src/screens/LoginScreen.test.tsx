import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LoginScreen } from './LoginScreen';

const token = 'a'.repeat(64);
const email = 'learner.one@gmail.com';
const password = 'fake-testing-password-only-123';

const setup = (overrides: Partial<Parameters<typeof LoginScreen>[0]> = {}) => {
  const handlers = {
    onLogin: vi.fn().mockResolvedValue(undefined),
    onRegister: vi.fn().mockResolvedValue('accepted'),
    onResend: vi.fn().mockResolvedValue('accepted'),
    onVerify: vi.fn().mockResolvedValue({ outcome: 'ok', token }),
    onComplete: vi.fn().mockResolvedValue('ok'),
    onRetryLogout: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
  render(<LoginScreen busy={false} message="" logoutFailed={false} {...handlers} />);
  return handlers;
};

async function openRegister() {
  fireEvent.click(screen.getByRole('button', { name: 'Tạo tài khoản mới' }));
  await waitFor(() => expect(document.activeElement?.id).toBe('register-email'));
}

async function submitEmail(value = email) {
  fireEvent.change(screen.getByLabelText('Email @gmail.com'), { target: { value } });
  fireEvent.click(screen.getByRole('button', { name: 'Gửi mã xác minh' }));
}

async function reachVerify(value = email) {
  await openRegister();
  await submitEmail(value);
  await waitFor(() => expect(screen.getByLabelText('Mã xác minh')).toBeTruthy());
  await waitFor(() => expect(document.activeElement?.id).toBe('verify-code'));
}

async function reachPassword() {
  await reachVerify();
  fireEvent.change(screen.getByLabelText('Mã xác minh'), { target: { value: '012345' } });
  fireEvent.click(screen.getByRole('button', { name: 'Xác minh email' }));
  await waitFor(() => expect(screen.getByLabelText('Mật khẩu (từ 15 ký tự)')).toBeTruthy());
  await waitFor(() => expect(document.activeElement?.id).toBe('register-password'));
}

async function fillPassword(overrides: { password?: string; confirm?: string; consent?: boolean } = {}) {
  fireEvent.change(screen.getByLabelText('Mật khẩu (từ 15 ký tự)'), {
    target: { value: overrides.password ?? password },
  });
  fireEvent.change(screen.getByLabelText('Nhập lại mật khẩu'), {
    target: { value: overrides.confirm ?? overrides.password ?? password },
  });
  if (overrides.consent !== false) fireEvent.click(screen.getByLabelText(/Tôi đồng ý điều khoản/));
}

afterEach(() => { vi.useRealTimers(); });

describe('màn hình đăng nhập', () => {
  it('gửi email hoặc tên tài khoản, xóa mật khẩu ngay và giữ định danh', async () => {
    const { onLogin } = setup();
    fireEvent.change(screen.getByLabelText('Email hoặc tên tài khoản'), { target: { value: 'learner_a' } });
    fireEvent.change(screen.getByLabelText('Mật khẩu'), { target: { value: password } });

    fireEvent.click(screen.getByRole('button', { name: 'Đăng nhập' }));

    expect(onLogin).toHaveBeenCalledWith('learner_a', password);
    expect((screen.getByLabelText('Mật khẩu') as HTMLInputElement).value).toBe('');
    expect((screen.getByLabelText('Email hoặc tên tài khoản') as HTMLInputElement).value).toBe('learner_a');
  });

  it('hiển thị lỗi trong banner phía trên form và vô hiệu hóa nút khi đang xử lý', () => {
    setup({ busy: true, message: 'Email/tên tài khoản hoặc mật khẩu chưa đúng.' });

    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('Không đăng nhập được.');
    expect(alert.textContent).toContain('chưa đúng.');

    const form = screen.getByRole('button', { name: 'Đang xử lý…' }).closest('form');
    expect(form).toBeTruthy();
    expect(alert.compareDocumentPosition(form as Node) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Đang xử lý…' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('cho thử đăng xuất lại khi lần trước chưa xác nhận', () => {
    const { onRetryLogout } = setup({ logoutFailed: true, message: 'Chưa xác nhận đăng xuất trên máy chủ.' });

    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('Chưa đăng xuất được.');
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

  it('giữ ghi chú tài khoản và nút tạo tài khoản mới, không có khối hỗ trợ trùng lặp', () => {
    setup();

    expect(screen.getByText('Luyện nói tiếng Anh, từng chút một.')).toBeTruthy();
    expect(screen.getByText('Mỗi buổi vài phút, nói hay gõ đều được.')).toBeTruthy();
    expect(screen.getByText(/Tài khoản cũ vẫn đăng nhập/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Tạo tài khoản mới' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /quên mật khẩu/i })).toBeNull();
  });

  it('hiện tiêu đề Đăng nhập trên header kèm nút đổi ngôn ngữ', () => {
    setup();

    const header = screen.getByRole('banner');
    expect(within(header).getByText('Đăng nhập')).toBeTruthy();
    expect(within(header).getByRole('button', { name: 'Chuyển sang tiếng Anh - en' })).toBeTruthy();
  });
});

describe('bước nhập email', () => {
  it('chỉ nhận email @gmail.com và không gọi API khi email sai', async () => {
    const { onRegister } = setup();
    await openRegister();
    await submitEmail('learner@example.com');

    expect(screen.getByRole('alert').textContent).toContain('Email phải có dạng ten@gmail.com.');
    expect(onRegister).not.toHaveBeenCalled();
  });

  it('gửi email đã chuẩn hoá và chuyển sang bước nhập mã', async () => {
    const { onRegister } = setup();
    await openRegister();
    await submitEmail('  Learner.One@Gmail.com ');

    expect(onRegister).toHaveBeenCalledWith(email);
    await waitFor(() => expect(screen.getByLabelText('Mã xác minh')).toBeTruthy());
    expect(screen.getByText(/Mã 6 chữ số đã được gửi tới learner\.one@gmail\.com/)).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain('Đã gửi mã');
  });

  it('báo email đã được đăng ký và yêu cầu dùng email khác', async () => {
    const onRegister = vi.fn().mockResolvedValue('registered');
    setup({ onRegister });
    await openRegister();
    await submitEmail();

    await waitFor(() => expect(screen.getByRole('alert').textContent)
      .toContain('Email này đã được đăng ký. Vui lòng dùng email khác.'));
    expect(screen.queryByLabelText('Mã xác minh')).toBeNull();
  });

  it('báo lỗi khi bị giới hạn tần suất', async () => {
    const onRegister = vi.fn().mockResolvedValue('throttled');
    setup({ onRegister });
    await openRegister();
    await submitEmail();

    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('quá nhiều lần'));
    expect(screen.queryByLabelText('Mã xác minh')).toBeNull();
  });
});

describe('bước nhập mã xác minh', () => {
  it('chỉ nhận 6 chữ số và báo lỗi mã sai', async () => {
    const onVerify = vi.fn().mockResolvedValue({ outcome: 'invalid' });
    setup({ onVerify });
    await reachVerify();

    const code = screen.getByLabelText('Mã xác minh') as HTMLInputElement;
    fireEvent.change(code, { target: { value: '12ab34' } });
    expect(code.value).toBe('1234');
    fireEvent.click(screen.getByRole('button', { name: 'Xác minh email' }));
    expect(screen.getByRole('alert').textContent).toContain('Nhập đủ 6 chữ số');
    expect(onVerify).not.toHaveBeenCalled();

    fireEvent.change(code, { target: { value: '012345' } });
    fireEvent.click(screen.getByRole('button', { name: 'Xác minh email' }));
    await waitFor(() => expect(onVerify).toHaveBeenCalledWith(email, '012345'));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('không đúng hoặc đã hết hạn'));
  });

  it('mã đúng chuyển sang bước tạo mật khẩu và giữ token xác minh', async () => {
    const { onVerify, onComplete } = setup();
    await reachVerify();
    fireEvent.change(screen.getByLabelText('Mã xác minh'), { target: { value: '012345' } });
    fireEvent.click(screen.getByRole('button', { name: 'Xác minh email' }));

    await waitFor(() => expect(screen.getByLabelText('Nhập lại mật khẩu')).toBeTruthy());
    expect(onVerify).toHaveBeenCalledWith(email, '012345');
    expect(screen.getByText(/Email learner\.one@gmail\.com đã được xác minh/)).toBeTruthy();

    await fillPassword();
    fireEvent.click(screen.getByRole('button', { name: 'Tạo tài khoản' }));
    await waitFor(() => expect(onComplete).toHaveBeenCalledWith(email, token, password));
  });

  it('vô hiệu hóa gửi lại trong 60 giây đầu và gửi lại sau khi hết chờ', async () => {
    vi.useFakeTimers();
    const { onResend } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Tạo tài khoản mới' }));
    fireEvent.change(screen.getByLabelText('Email @gmail.com'), { target: { value: email } });
    fireEvent.click(screen.getByRole('button', { name: 'Gửi mã xác minh' }));
    await act(async () => { await Promise.resolve(); });

    const resend = screen.getByRole('button', { name: 'Gửi lại sau 60s' }) as HTMLButtonElement;
    expect(resend.disabled).toBe(true);

    for (let second = 0; second < 60; second += 1) {
      await act(async () => {
        vi.advanceTimersByTime(1000);
        await Promise.resolve();
      });
    }

    const ready = screen.getByRole('button', { name: 'Gửi lại mã' }) as HTMLButtonElement;
    expect(ready.disabled).toBe(false);
    fireEvent.click(ready);
    await act(async () => { await Promise.resolve(); });
    expect(onResend).toHaveBeenCalledWith(email);
    expect(screen.getByRole('status').textContent).toContain('Đã gửi lại mã mới');
  });

  it('đổi email quay lại bước nhập email và giữ email đã nhập', async () => {
    setup();
    await reachVerify();

    fireEvent.click(screen.getByRole('button', { name: 'Đổi email' }));

    await waitFor(() => expect((screen.getByLabelText('Email @gmail.com') as HTMLInputElement).value).toBe(email));
  });
});

describe('bước tạo mật khẩu', () => {
  it('bắt buộc mật khẩu từ 15 ký tự', async () => {
    const { onComplete } = setup();
    await reachPassword();
    await fillPassword({ password: 'x'.repeat(14) });

    fireEvent.click(screen.getByRole('button', { name: 'Tạo tài khoản' }));

    expect(screen.getByRole('alert').textContent).toContain('Mật khẩu cần từ 15 đến 128 ký tự.');
    expect(onComplete).not.toHaveBeenCalled();
  });

  it('bắt buộc nhập lại đúng mật khẩu', async () => {
    const { onComplete } = setup();
    await reachPassword();
    await fillPassword({ confirm: 'khac-mat-khau-123456' });

    fireEvent.click(screen.getByRole('button', { name: 'Tạo tài khoản' }));

    expect(screen.getByRole('alert').textContent).toContain('Mật khẩu nhập lại chưa khớp.');
    expect(onComplete).not.toHaveBeenCalled();
  });

  it('bắt buộc đồng ý điều khoản và quyền riêng tư', async () => {
    const { onComplete } = setup();
    await reachPassword();
    await fillPassword({ consent: false });

    fireEvent.click(screen.getByRole('button', { name: 'Tạo tài khoản' }));

    expect(screen.getByRole('alert').textContent).toContain('Bạn cần đồng ý điều khoản và quyền riêng tư');
    expect(onComplete).not.toHaveBeenCalled();
  });

  it('gửi email, token và mật khẩu đã kiểm tra', async () => {
    const { onComplete } = setup();
    await reachPassword();
    await fillPassword();

    fireEvent.click(screen.getByRole('button', { name: 'Tạo tài khoản' }));

    expect(onComplete).toHaveBeenCalledWith(email, token, password);
  });

  it('báo phiên xác minh hết hạn và cho quay lại nhập mã', async () => {
    const onComplete = vi.fn().mockResolvedValue('invalid');
    setup({ onComplete });
    await reachPassword();
    await fillPassword();
    fireEvent.click(screen.getByRole('button', { name: 'Tạo tài khoản' }));

    await waitFor(() => expect(screen.getByRole('alert').textContent)
      .toContain('Phiên xác minh đã hết hạn'));

    fireEvent.click(screen.getByRole('button', { name: 'Quay lại nhập mã' }));
    await waitFor(() => expect(screen.getByLabelText('Mã xác minh')).toBeTruthy());
  });
});
