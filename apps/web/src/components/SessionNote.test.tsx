import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { ConversationNote } from '@companion/shared';
import { SessionNote } from './SessionNote';

const id = '00000000-0000-4000-8000-000000000015';
const saved = {
  content: 'Từ vựng: order a latte',
  createdAt: '2026-11-09T10:00:00.000Z',
  updatedAt: '2026-11-09T10:00:00.000Z',
};
const response = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });

/** Giữ ghi chú trong state như ConversationPanel để kiểm tra luồng thật. */
function Harness({ initial, onChange }: { initial: ConversationNote | null; onChange: (note: ConversationNote | null) => void }) {
  const [note, setNote] = useState(initial);
  return (
    <SessionNote
      conversationId={id}
      note={note}
      onChange={(value) => { setNote(value); onChange(value); }}
    />
  );
}

describe('Ghi chú học tập', () => {
  it('bảng ghi chú dạng trang của màn nhận xét vẫn lưu qua PUT', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response(saved));
    vi.stubGlobal('fetch', fetchMock);
    const onChange = vi.fn();
    render(<SessionNote variant="page" conversationId={id} note={null} onChange={onChange} />);

    fireEvent.click(screen.getByRole('button', { name: 'Ghi chú của buổi' }));
    expect(screen.getByText('Chưa có ghi chú cho buổi này.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Thêm ghi chú' }));
    fireEvent.change(screen.getByLabelText('Nội dung ghi chú'), { target: { value: 'Từ vựng: order a latte' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu ghi chú' }));

    expect(await screen.findByText('Đã lưu ghi chú.')).toBeTruthy();
    expect(onChange).toHaveBeenCalledWith(saved);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe(`/api/conversations/${id}/note`);
    expect(init.method).toBe('PUT');
  });

  it('tạo ghi chú mới bằng PUT và báo đã lưu', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response(saved));
    vi.stubGlobal('fetch', fetchMock);
    const onChange = vi.fn();
    render(<Harness initial={null} onChange={onChange} />);

    fireEvent.click(screen.getByRole('button', { name: 'Ghi chú' }));
    expect(screen.getByText('Chưa có ghi chú cho buổi này.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Thêm ghi chú' }));
    fireEvent.change(screen.getByLabelText('Nội dung ghi chú'), { target: { value: '  Từ vựng: order a latte  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu ghi chú' }));

    expect(await screen.findByText('Đã lưu ghi chú.')).toBeTruthy();
    expect(screen.getByText('Từ vựng: order a latte')).toBeTruthy();
    expect(onChange).toHaveBeenCalledWith(saved);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe(`/api/conversations/${id}/note`);
    expect(init.method).toBe('PUT');
    expect(JSON.parse(init.body)).toEqual({ content: 'Từ vựng: order a latte' });
  });

  it('sửa ghi chú đã lưu', async () => {
    const updated = { ...saved, content: 'Ghi chú mới', updatedAt: '2026-11-09T11:00:00.000Z' };
    const fetchMock = vi.fn().mockResolvedValue(response(updated));
    vi.stubGlobal('fetch', fetchMock);
    const onChange = vi.fn();
    render(<Harness initial={saved} onChange={onChange} />);

    fireEvent.click(screen.getByRole('button', { name: 'Ghi chú' }));
    expect(screen.getByText('Từ vựng: order a latte')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Sửa ghi chú' }));
    fireEvent.change(screen.getByLabelText('Nội dung ghi chú'), { target: { value: 'Ghi chú mới' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu ghi chú' }));

    expect(await screen.findByText('Ghi chú mới')).toBeTruthy();
    expect(onChange).toHaveBeenCalledWith(updated);
  });

  it('xóa ghi chú sau khi xác nhận', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchMock);
    const onChange = vi.fn();
    render(<Harness initial={saved} onChange={onChange} />);

    fireEvent.click(screen.getByRole('button', { name: 'Ghi chú' }));
    fireEvent.click(screen.getByRole('button', { name: 'Xóa ghi chú' }));
    expect(screen.getByText('Bạn có chắc muốn xóa ghi chú này?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận xóa' }));

    expect(await screen.findByText('Đã xóa ghi chú.')).toBeTruthy();
    expect(onChange).toHaveBeenCalledWith(null);
    expect(screen.getByText('Chưa có ghi chú cho buổi này.')).toBeTruthy();
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe(`/api/conversations/${id}/note`);
    expect(init.method).toBe('DELETE');
  });

  it('giữ nội dung và báo lỗi khi lưu thất bại', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('network')));
    render(<SessionNote conversationId={id} note={null} onChange={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Ghi chú' }));
    fireEvent.click(screen.getByRole('button', { name: 'Thêm ghi chú' }));
    fireEvent.change(screen.getByLabelText('Nội dung ghi chú'), { target: { value: 'Giữ lại nội dung' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu ghi chú' }));

    expect(await screen.findByText('Không lưu được ghi chú. Hãy thử lại.')).toBeTruthy();
    expect((screen.getByLabelText('Nội dung ghi chú') as HTMLTextAreaElement).value).toBe('Giữ lại nội dung');
  });
});
