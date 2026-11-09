import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Topic } from '@companion/shared';
import { HomeScreen } from './HomeScreen';

const conversationId = '00000000-0000-4000-8000-000000000015';
const topic: Topic = {
  id: 'ordering-coffee',
  title: 'Ordering coffee',
  description: 'Practise polite requests and simple choices at a café.',
  level: 'A2',
};
const json = (value: unknown) => new Response(JSON.stringify(value));
const page = (items: unknown[], total = items.length) => ({ items, total, nextCursor: null });

describe('Trang chủ', () => {
  it('hiện chủ đề hôm nay, cho đổi chủ đề và bắt đầu buổi với chủ đề đang chọn', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(page([{ id: conversationId, createdAt: '2026-10-21T00:00:00.000Z', topic: topic.id, topicTitle: topic.title }]))));
    const onStartPractice = vi.fn().mockResolvedValue(undefined);
    const onRotateTopic = vi.fn();
    render(<HomeScreen username="learner_a" topic={topic} topicState="ready" onRotateTopic={onRotateTopic}
      onReloadTopic={vi.fn()} onStartPractice={onStartPractice} onOpenSession={vi.fn()} />);

    expect(screen.getByText('Chào, learner_a.')).toBeTruthy();
    expect(screen.getByText('Ordering coffee')).toBeTruthy();
    expect(screen.getByText(/polite requests/)).toBeTruthy();
    expect(await screen.findByText('1 buổi')).toBeTruthy();
    expect(screen.queryByText(/streak|XP|CEFR|mục tiêu 15|điểm phát âm/i)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Đổi chủ đề' }));
    expect(onRotateTopic).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Bắt đầu buổi' }));
    await waitFor(() => expect(onStartPractice).toHaveBeenCalledWith(topic.id));
  });

  it('hiển thị trạng thái rỗng thật và bắt đầu buổi đầu tiên với chủ đề hôm nay', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(page([]))));
    const onStartPractice = vi.fn().mockResolvedValue(undefined);
    render(<HomeScreen username="learner_a" topic={topic} topicState="ready" onRotateTopic={vi.fn()}
      onReloadTopic={vi.fn()} onStartPractice={onStartPractice} onOpenSession={vi.fn()} />);

    expect(await screen.findByText(/Chưa có buổi luyện nào/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Bắt đầu buổi đầu tiên' }));
    await waitFor(() => expect(onStartPractice).toHaveBeenCalledWith(topic.id));
  });

  it('báo lỗi tải chủ đề và cho thử lại, không bắt đầu buổi khi chưa có chủ đề', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(page([]))));
    const onReloadTopic = vi.fn();
    render(<HomeScreen username="learner_a" topic={null} topicState="error" onRotateTopic={vi.fn()}
      onReloadTopic={onReloadTopic} onStartPractice={vi.fn()} onOpenSession={vi.fn()} />);

    expect(await screen.findByText('Không tải được chủ đề hôm nay.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Bắt đầu buổi' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(onReloadTopic).toHaveBeenCalledTimes(1);
  });
});
