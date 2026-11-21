import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConversationPanel } from './ConversationPanel';
import { practiceTimerStoragePrefix } from '../hooks/usePracticeTimer';
import { startAudioRecording } from '../lib/audio-recorder';

vi.mock('../lib/audio-recorder', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/audio-recorder')>();
  return { ...actual, startAudioRecording: vi.fn() };
});

const start = vi.mocked(startAudioRecording);
const id = '00000000-0000-4000-8000-000000000015';
const topicId = 'ordering-coffee';
const summary = { id, createdAt: '2026-11-13T07:55:00.000Z', topic: topicId, topicTitle: 'Ordering coffee', durationMinutes: 5 };
const turn = {
  turnId: '00000000-0000-4000-8000-000000000016', input: 'Hello!', status: 'replied', answer: 'Hi there.',
};
const response = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });
const page = (items: unknown[], total = items.length) => ({ items, total, nextCursor: null });

/** Giả lập buổi đã bắt đầu 6 phút trước trong tab này để mốc 5 phút đã qua ngay khi mở. */
function seedElapsed(minutesAgo = 6) {
  sessionStorage.setItem(`${practiceTimerStoragePrefix}${id}`, String(Date.now() - minutesAgo * 60_000));
}

async function setup(fetchMock = vi.fn(), turns: unknown[] = [turn]) {
  fetchMock.mockResolvedValueOnce(response(page([summary]))).mockResolvedValueOnce(response({ ...summary, turns }));
  vi.stubGlobal('fetch', fetchMock);
  render(<ConversationPanel newSessionTopicId={topicId} newSessionDurationMinutes={5} />);
  return fetchMock;
}

beforeEach(() => {
  sessionStorage.clear();
  start.mockReset();
});

afterEach(() => {
  sessionStorage.clear();
});

describe('nhắc mốc thời lượng trong màn luyện tập', () => {
  it('tới mốc hiện băng nhắc không chặn gửi lượt, Tiếp tục hiện thời gian vượt mốc', async () => {
    seedElapsed();
    const fetchMock = await setup();
    fetchMock.mockImplementationOnce(async (_url: string, init: RequestInit) =>
      response({ ...JSON.parse(init.body as string), status: 'replied', answer: 'Tell me more.' }));

    const reminder = (await screen.findByText(/Đã tới mốc 5:00/)).closest('.practice-timer-reminder') as HTMLElement;
    expect(screen.getByRole('timer').textContent).toMatch(/Đã luyện 6:0\d \/ 5:00/);
    expect(within(reminder).getByRole('button', { name: 'Tiếp tục' })).toBeTruthy();

    // Không chặn thao tác: vẫn gửi được lượt khi đang hiện lời nhắc.
    fireEvent.change(screen.getByLabelText('Tin nhắn tiếng Anh'), { target: { value: 'I keep going.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Gửi tin nhắn' }));
    expect(await screen.findByText('Tell me more.')).toBeTruthy();

    fireEvent.click(within(reminder).getByRole('button', { name: 'Tiếp tục' }));
    expect(screen.queryByText(/Đã tới mốc 5:00/)).toBeNull();
    expect(screen.getByRole('timer').textContent).toMatch(/Vượt mốc 1:0\d/);
  });

  it('đang ghi âm thì hoãn lời nhắc tới khi lượt kết thúc', async () => {
    seedElapsed();
    await setup();
    await screen.findByLabelText('Tin nhắn tiếng Anh');
    start.mockResolvedValue({
      mimeType: 'audio/webm', done: new Promise<Blob | null>(() => undefined), stop: vi.fn(), cancel: vi.fn(),
    });

    fireEvent.click(screen.getByRole('button', { name: 'Nhấn để nói' }));
    expect(await screen.findByRole('button', { name: 'Hủy bản ghi' })).toBeTruthy();
    expect(screen.queryByText(/Đã tới mốc 5:00/)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Hủy bản ghi' }));
    expect(await screen.findByText(/Đã tới mốc 5:00/)).toBeTruthy();
  });

  it('buổi chưa có lượt trả lời thì lời nhắc không mời kết thúc', async () => {
    seedElapsed();
    await setup(vi.fn(), []);
    await screen.findByLabelText('Tin nhắn tiếng Anh');

    const reminder = (await screen.findByText(/Đã tới mốc 5:00/)).closest('.practice-timer-reminder') as HTMLElement;
    expect(within(reminder).queryByRole('button', { name: 'Kết thúc' })).toBeNull();
    expect(within(reminder).getByRole('button', { name: 'Tiếp tục' })).toBeTruthy();
  });

  it('nút Kết thúc trong lời nhắc dùng đúng luồng xác nhận kết thúc hiện có', async () => {
    seedElapsed();
    await setup();
    await screen.findByLabelText('Tin nhắn tiếng Anh');

    const reminder = (await screen.findByText(/Đã tới mốc 5:00/)).closest('.practice-timer-reminder') as HTMLElement;
    fireEvent.click(within(reminder).getByRole('button', { name: 'Kết thúc' }));

    expect(screen.getByText('Bạn có chắc muốn kết thúc buổi? Sau khi kết thúc, bạn không thể gửi thêm câu trả lời.')).toBeTruthy();
  });
});
