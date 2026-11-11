import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ConversationPanel } from './ConversationPanel';
import { RecordingError, startAudioRecording } from '../lib/audio-recorder';

vi.mock('../lib/audio-recorder', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/audio-recorder')>();
  return { ...actual, startAudioRecording: vi.fn() };
});

const start = vi.mocked(startAudioRecording);
const id = '00000000-0000-4000-8000-000000000015';
const summary = { id, createdAt: '2026-10-21T00:00:00.000Z', topic: 'ordering-coffee', topicTitle: 'Ordering coffee' };
const answered = { turnId: '00000000-0000-4000-8000-000000000016', input: 'Hello! I would like to practice speaking English.', status: 'replied', answer: 'Hi! Tell me more.' };
const response = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });
const page = (items: unknown[], total = items.length) => ({ items, total, nextCursor: null });
const blob = () => new Blob(['fake-audio'], { type: 'audio/webm' });
const audioCalls = (fetchMock: ReturnType<typeof vi.fn>) => fetchMock.mock.calls.filter(([url]) => String(url).includes('/audio'));

const setup = async (fetchMock = vi.fn()) => {
  fetchMock.mockResolvedValueOnce(response(page([summary]))).mockResolvedValueOnce(response({ ...summary, turns: [] }));
  vi.stubGlobal('fetch', fetchMock);
  render(<ConversationPanel newSessionTopicId="ordering-coffee" />);
  await screen.findByLabelText('Tin nhắn tiếng Anh');
  return fetchMock;
};

beforeEach(() => { start.mockReset(); });

describe('ghi âm trong hội thoại', () => {
  it('ghi âm, gửi và hiển thị bản chép lời cùng câu trả lời', async () => {
    const fetchMock = await setup();
    fetchMock.mockImplementationOnce(async () => response(answered));
    start.mockResolvedValue({ mimeType: 'audio/webm', done: Promise.resolve(blob()), stop: vi.fn(), cancel: vi.fn() });
    fireEvent.click(screen.getByRole('button', { name: 'Nhấn để nói' }));
    expect(await screen.findByText('Hi! Tell me more.')).toBeTruthy();
    const [url, init] = audioCalls(fetchMock)[0] as [string, RequestInit];
    expect(url).toMatch(/\/api\/conversations\/[0-9a-f-]+\/turns\/[0-9a-f-]+\/audio$/);
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>)['Content-Type']).toBe('audio/webm');
    expect(init.body).toBeInstanceOf(Blob);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByLabelText(/GOOGLE|GEMINI|API_KEY/i)).toBeNull();
  });

  it('báo lỗi khi bị từ chối quyền micro', async () => {
    await setup();
    start.mockRejectedValue(new RecordingError('denied'));
    fireEvent.click(screen.getByRole('button', { name: 'Nhấn để nói' }));
    expect((await screen.findByRole('alert')).textContent).toContain('từ chối quyền micro');
  });

  it('gửi lại bản ghi bằng đúng lượt sau lỗi mạng', async () => {
    const fetchMock = await setup();
    fetchMock.mockImplementationOnce(async () => { throw new TypeError('network'); }).mockImplementationOnce(async () => response(answered));
    start.mockResolvedValue({ mimeType: 'audio/webm', done: Promise.resolve(blob()), stop: vi.fn(), cancel: vi.fn() });
    fireEvent.click(screen.getByRole('button', { name: 'Nhấn để nói' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Gửi lại bản ghi' }));
    expect(await screen.findByText('Hi! Tell me more.')).toBeTruthy();
    const calls = audioCalls(fetchMock) as [string, RequestInit][];
    expect(calls).toHaveLength(2);
    expect(calls[1]![0]).toBe(calls[0]![0]);
    expect(calls[1]![1].body).toBe(calls[0]![1].body);
  });

  it('503 giữ bản ghi để gửi lại cùng lượt; 502 thì bỏ bản ghi', async () => {
    const fetchMock = await setup();
    fetchMock.mockImplementationOnce(async () => response({}, 503)).mockImplementationOnce(async () => response({}, 502));
    start.mockResolvedValue({ mimeType: 'audio/webm', done: Promise.resolve(blob()), stop: vi.fn(), cancel: vi.fn() });
    fireEvent.click(screen.getByRole('button', { name: 'Nhấn để nói' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Gửi lại bản ghi' }));
    expect((await screen.findByRole('alert')).textContent).toContain('ghi một lượt mới');
    expect(screen.queryByRole('button', { name: 'Gửi lại bản ghi' })).toBeNull();
    const calls = audioCalls(fetchMock) as [string, RequestInit][];
    expect(calls).toHaveLength(2);
    expect(calls[1]![0]).toBe(calls[0]![0]);
  });

  it('hủy bản ghi không gửi lên máy chủ', async () => {
    const fetchMock = await setup();
    const cancel = vi.fn();
    start.mockResolvedValue({ mimeType: 'audio/webm', done: new Promise(() => {}), stop: vi.fn(), cancel });
    fireEvent.click(screen.getByRole('button', { name: 'Nhấn để nói' }));
    await screen.findByText(/Đang ghi âm/);
    fireEvent.click(screen.getByRole('button', { name: 'Hủy bản ghi' }));
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(audioCalls(fetchMock)).toHaveLength(0);
    expect((await screen.findByRole('alert')).textContent).toContain('Đã hủy bản ghi');
  });

  it('báo lỗi dễ hiểu khi STT bị từ chối hoặc bản ghi quá lớn', async () => {
    const fetchMock = await setup();
    fetchMock.mockImplementationOnce(async () => response({}, 422)).mockImplementationOnce(async () => response({}, 413));
    start.mockResolvedValue({ mimeType: 'audio/webm', done: Promise.resolve(blob()), stop: vi.fn(), cancel: vi.fn() });
    fireEvent.click(screen.getByRole('button', { name: 'Nhấn để nói' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Không nhận dạng được giọng nói');
    start.mockResolvedValue({ mimeType: 'audio/webm', done: Promise.resolve(blob()), stop: vi.fn(), cancel: vi.fn() });
    fireEvent.click(screen.getByRole('button', { name: 'Nhấn để nói' }));
    expect((await screen.findByRole('alert')).textContent).toContain('quá lớn');
  });

  it('lượt transcribed hiện bản chép lời và cho thử lại câu trả lời', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(response(page([summary]))).mockResolvedValueOnce(response({
      ...summary,
      turns: [{ ...answered, status: 'transcribed', answer: null }],
    }));
    vi.stubGlobal('fetch', fetchMock);
    render(<ConversationPanel newSessionTopicId="ordering-coffee" />);
    expect(await screen.findByText('Đã chép lời, chưa có câu trả lời.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Chuẩn bị thử lại' })).toBeTruthy();
  });
});
