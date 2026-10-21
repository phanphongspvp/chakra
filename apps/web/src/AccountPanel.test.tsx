import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AccountPanel } from './AccountPanel';

vi.mock('./ConversationPanel', () => ({ ConversationPanel: () => null }));

const profile = () => ({
  user: { id: '00000000-0000-4000-8000-000000000010', username: 'learner_a', createdAt: '2026-10-19T00:00:00.000Z' },
  expiresAt: new Date(Date.now() + 3600000).toISOString(),
});
const response = (value = profile()) => new Response(JSON.stringify(value));

async function fillLogin() {
  await screen.findByLabelText('Tên tài khoản');
  fireEvent.change(screen.getByLabelText('Tên tài khoản'), { target: { value: 'learner_a' } });
  fireEvent.change(screen.getByLabelText('Mật khẩu'), { target: { value: 'fake-testing-password-only-123' } });
  fireEvent.click(screen.getByRole('button', { name: 'Đăng nhập' }));
}

describe('tài khoản riêng tư', () => {
  it('kiểm tra phiên lúc tải và hiển thị hồ sơ khi tải lại', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response());
    vi.stubGlobal('fetch', fetchMock);
    render(<AccountPanel />);
    expect(screen.getByText('Đang kiểm tra phiên…')).toBeTruthy();
    expect(await screen.findByText('learner_a')).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/me', expect.objectContaining({ cache: 'no-store', credentials: 'same-origin' }));
  });

  it('đăng nhập rồi đăng xuất, xóa mật khẩu và dữ liệu riêng tư khỏi giao diện', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response('{}', { status: 401 }))
      .mockResolvedValueOnce(response()).mockResolvedValueOnce(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchMock);
    render(<AccountPanel />);
    await fillLogin();
    expect(await screen.findByText('learner_a')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Đăng xuất' }));
    expect(screen.queryByText('learner_a')).toBeNull();
    await screen.findByRole('button', { name: 'Đăng nhập' });
    expect((screen.getByLabelText('Mật khẩu') as HTMLInputElement).value).toBe('');
    expect(fetchMock.mock.calls.map(([path]) => path)).toEqual(['/api/auth/me', '/api/auth/login', '/api/auth/logout']);
  });

  it.each([401, 429, 503])('hiển thị lỗi đăng nhập HTTP %s mà không giữ mật khẩu', async (status) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(new Response('{}', { status: 401 }))
      .mockResolvedValueOnce(new Response('{}', { status })));
    render(<AccountPanel />);
    await fillLogin();
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain(status === 429 ? 'quá nhiều lần' : 'Không thể đăng nhập');
    expect((screen.getByLabelText('Mật khẩu') as HTMLInputElement).value).toBe('');
    expect(screen.queryByRole('button', { name: 'Đăng xuất' })).toBeNull();
  });

  it('vô hiệu hóa tài khoản hoặc phiên bị thu hồi khi quay lại tab sẽ xóa hồ sơ', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(response()).mockResolvedValueOnce(new Response('{}', { status: 401 })));
    render(<AccountPanel />);
    await screen.findByText('learner_a');
    fireEvent.focus(window);
    expect(screen.queryByText('learner_a')).toBeNull();
    await screen.findByLabelText('Tên tài khoản');
  });

  it('tự xóa hồ sơ đúng thời hạn phiên mà không chờ thao tác tiếp theo', async () => {
    vi.useFakeTimers();
    const value = profile();
    value.expiresAt = new Date(Date.now() + 1000).toISOString();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(value)));
    render(<AccountPanel />);
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(screen.getByText('learner_a')).toBeTruthy();
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(screen.queryByText('learner_a')).toBeNull();
    expect(screen.getByRole('alert').textContent).toContain('hết hạn');
  });

  it('đăng xuất lỗi mạng xóa dữ liệu nhưng báo chưa thu hồi và cho thử lại', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(response())
      .mockRejectedValueOnce(new TypeError('network')).mockResolvedValueOnce(new Response(null, { status: 204 })));
    render(<AccountPanel />);
    await screen.findByText('learner_a');
    fireEvent.click(screen.getByRole('button', { name: 'Đăng xuất' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.queryByText('learner_a')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Thử đăng xuất lại' }));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });

  it('quay lại tab trong lúc chờ đăng xuất không làm hồ sơ riêng tư hiện lại', async () => {
    let finishLogout!: (value: Response) => void;
    const fetchMock = vi.fn().mockResolvedValueOnce(response())
      .mockImplementationOnce(() => new Promise<Response>((resolve) => { finishLogout = resolve; }))
      .mockResolvedValue(response());
    vi.stubGlobal('fetch', fetchMock);
    render(<AccountPanel />);
    await screen.findByText('learner_a');
    fireEvent.click(screen.getByRole('button', { name: 'Đăng xuất' }));
    await act(async () => { fireEvent.focus(window); });
    expect(screen.queryByText('learner_a')).toBeNull();
    await act(async () => { finishLogout(new Response(null, { status: 204 })); });
    expect(screen.queryByText('learner_a')).toBeNull();
  });
});
