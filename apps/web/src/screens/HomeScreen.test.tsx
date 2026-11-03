import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { HomeScreen } from './HomeScreen';

const conversationId = '00000000-0000-4000-8000-000000000015';
const json = (value: unknown) => new Response(JSON.stringify(value));

describe('Trang chủ', () => {
  it('chỉ hiển thị buổi luyện thật và mở được buổi gần nhất', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json([{ id: conversationId, createdAt: '2026-10-21T00:00:00.000Z' }])));
    const onStartPractice = vi.fn();
    const onOpenSession = vi.fn();
    render(<HomeScreen username="learner_a" onStartPractice={onStartPractice} onOpenSession={onOpenSession} />);

    expect(screen.getByText('Chào, learner_a.')).toBeTruthy();
    expect(await screen.findByText('1 buổi')).toBeTruthy();
    expect(screen.queryByText(/streak|XP|CEFR|mục tiêu 15|điểm phát âm/i)).toBeNull();
    expect(screen.getByRole('button', { name: 'Bắt đầu luyện nói' }).className).toContain('button-primary');

    fireEvent.click(screen.getByRole('button', { name: 'Mở' }));
    expect(onOpenSession).toHaveBeenCalledWith(conversationId);
  });

  it('hiển thị trạng thái rỗng thật khi chưa có buổi luyện', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json([])));
    const onStartPractice = vi.fn();
    render(<HomeScreen username="learner_a" onStartPractice={onStartPractice} onOpenSession={vi.fn()} />);

    expect(await screen.findByText(/Chưa có buổi luyện nào/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Bắt đầu buổi đầu tiên' }));
    expect(onStartPractice).toHaveBeenCalledTimes(1);
  });
});
