import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConversationPanel } from './ConversationPanel';

vi.mock('../lib/audio-peaks', () => ({
  readAudioPeaks: vi.fn(async () => ({ duration: 9, peaks: [0.1, 0.5, 1, 0.2] })),
}));

const id = '00000000-0000-4000-8000-000000000030';
const summary = { id, createdAt: '2026-11-10T00:00:00.000Z', topic: 'ordering-coffee', topicTitle: 'Ordering coffee' };
const answered = {
  turnId: '00000000-0000-4000-8000-000000000031',
  input: 'One small latte, please.',
  status: 'replied',
  answer: 'Would you like it hot or iced?',
};
const response = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });
const page = (items: unknown[], total = items.length) => ({ items, total, nextCursor: null });
const audio = () => new Response('RIFF0000WAVE', { status: 200, headers: { 'content-type': 'audio/wav' } });

beforeEach(() => {
  Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: vi.fn(() => 'blob:speech') });
  Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: vi.fn() });
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined);
});

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('waveform và thời lượng của câu trả lời AI', () => {
  it('hiện waveform với thời lượng thật và tô tiến trình khi phát', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response(page([summary])))
      .mockResolvedValueOnce(response({ ...summary, turns: [answered] }))
      .mockResolvedValueOnce(audio());
    vi.stubGlobal('fetch', fetchMock);
    render(<ConversationPanel newSessionTopicId="ordering-coffee" />);

    expect(await screen.findByRole('img', { name: 'Âm thanh chưa đọc được thời lượng' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Phát' }));

    expect(await screen.findByRole('button', { name: 'Dừng' }, { timeout: 5000 })).toBeTruthy();
    expect(await screen.findByText('Đang phát')).toBeTruthy();
    expect(await screen.findByText('0:09')).toBeTruthy();
    const wave = screen.getByRole('img', { name: 'Âm thanh 0:09' });
    expect(wave.querySelectorAll('rect')).toHaveLength(4);

    const player = document.querySelector('audio')!;
    Object.defineProperty(player, 'duration', { configurable: true, value: 9 });
    Object.defineProperty(player, 'currentTime', { configurable: true, value: 4.5 });
    fireEvent.timeUpdate(player);

    expect(Array.from(wave.querySelectorAll('rect')).map((bar) => bar.getAttribute('fill-opacity')))
      .toEqual(['1', '1', '0.3', '0.3']);
  });

  it('báo đang tạo giọng nói trong lúc chờ âm thanh', async () => {
    let finish!: (value: Response) => void;
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response(page([summary])))
      .mockResolvedValueOnce(response({ ...summary, turns: [answered] }))
      .mockImplementationOnce(() => new Promise<Response>((resolve) => { finish = resolve; }));
    vi.stubGlobal('fetch', fetchMock);
    render(<ConversationPanel newSessionTopicId="ordering-coffee" />);

    fireEvent.click(await screen.findByRole('button', { name: 'Phát' }));
    expect(await screen.findByText('Đang tạo giọng nói…')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Đang tạo giọng nói…' }).hasAttribute('disabled')).toBe(true);
    finish(audio());
    expect(await screen.findByRole('button', { name: 'Dừng' })).toBeTruthy();
  });
});
