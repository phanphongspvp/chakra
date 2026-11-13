import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Topic } from '@companion/shared';
import { TodayTopicCard } from './TodayTopicCard';

const topic: Topic = {
  id: 'ordering-coffee',
  title: 'Ordering coffee',
  description: 'Practise polite requests and simple choices at a café.',
  level: 'A2',
};

function renderCard(overrides: Partial<Parameters<typeof TodayTopicCard>[0]> = {}) {
  return render(<TodayTopicCard topic={topic} state="ready" starting={false} startFailed={false}
    onStart={vi.fn()} onChange={vi.fn()} onReload={vi.fn()} {...overrides} />);
}

describe('thẻ chủ đề hôm nay', () => {
  it('hiện nhãn, trình độ thật và hai nút bắt đầu, đổi chủ đề', () => {
    renderCard({ topic: { ...topic, level: 'A1' } });

    expect(screen.getByText('Chủ đề hôm nay')).toBeTruthy();
    expect(screen.getByText('Trình độ A1')).toBeTruthy();
    expect(screen.getByText('Ordering coffee')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Bắt đầu buổi nói' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Đổi chủ đề' })).toBeTruthy();
  });

  it('khóa nút bắt đầu và đổi chủ đề trong lúc đang tạo buổi', () => {
    renderCard({ starting: true });

    expect(screen.getByRole('button', { name: 'Đang tạo buổi…' })).toHaveProperty('disabled', true);
    expect(screen.getByRole('button', { name: 'Đổi chủ đề' })).toHaveProperty('disabled', true);
  });

  it('hiện lỗi tạo buổi trong thẻ', () => {
    renderCard({ startFailed: true });

    expect(screen.getByRole('alert').textContent).toBe('Không tạo được buổi luyện. Hãy thử lại.');
  });

  it('đang tải chủ đề thì chưa có nút bắt đầu', () => {
    renderCard({ topic: null, state: 'loading' });

    expect(screen.getByRole('status').textContent).toBe('Đang tải chủ đề hôm nay…');
    expect(screen.queryByRole('button', { name: 'Bắt đầu buổi nói' })).toBeNull();
  });

  it('lỗi tải chủ đề có nút thử lại gọi lại hành vi tải', () => {
    const onReload = vi.fn();
    renderCard({ topic: null, state: 'error', onReload });

    expect(screen.getByText('Không tải được chủ đề hôm nay.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(onReload).toHaveBeenCalledTimes(1);
  });
});
