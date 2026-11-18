import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PracticeTimer } from './PracticeTimer';

describe('đồng hồ màn luyện tập', () => {
  it('hiện thời gian đã luyện trên mốc mục tiêu', () => {
    render(<PracticeTimer elapsedSeconds={72} targetSeconds={300} overtimeSeconds={0} continued={false} />);

    const timer = screen.getByRole('timer');
    expect(timer.textContent).toBe('Đã luyện 1:12 / 5:00');
  });

  it('hiện thời gian vượt mốc sau khi chọn tiếp tục', () => {
    render(<PracticeTimer elapsedSeconds={330} targetSeconds={300} overtimeSeconds={30} continued />);

    expect(screen.getByRole('timer').textContent).toBe('Đã luyện 5:30 / 5:00 · Vượt mốc 0:30');
  });
});
