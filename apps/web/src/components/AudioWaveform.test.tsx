import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AudioWaveform } from './AudioWaveform';

describe('AudioWaveform', () => {
  it('vẽ đúng số cột và tô phần đã phát theo tiến trình', () => {
    const { container } = render(<AudioWaveform peaks={[0, 0.5, 1, 0.25]} progress={0.5} label="Âm thanh 0:09" />);

    const wave = screen.getByRole('img', { name: 'Âm thanh 0:09' });
    expect(wave.tagName.toLowerCase()).toBe('svg');
    const bars = Array.from(container.querySelectorAll('rect'));
    expect(bars).toHaveLength(4);
    expect(bars.map((bar) => bar.getAttribute('fill-opacity'))).toEqual(['1', '1', '0.3', '0.3']);
  });

  it('dùng thanh tiến trình đơn giản khi chưa có peaks', () => {
    const { container } = render(<AudioWaveform peaks={null} progress={0.25} label="Chưa rõ thời lượng" />);

    expect(screen.getByRole('img', { name: 'Chưa rõ thời lượng' })).toBeTruthy();
    expect(container.querySelector('svg')).toBeNull();
    expect((container.querySelector('.speech-track-fill') as HTMLElement).style.width).toBe('25%');
  });

  it('kẹp tiến trình trong khoảng 0 đến 1', () => {
    const { container } = render(<AudioWaveform peaks={null} progress={2} label="Âm thanh" />);
    expect((container.querySelector('.speech-track-fill') as HTMLElement).style.width).toBe('100%');
  });
});
