import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider';
import { MilestoneCongrats } from './MilestoneCongrats';

function Harness() {
  const [visible, setVisible] = useState(true);
  return visible
    ? <MilestoneCongrats milestone="first-session" onDismiss={() => setVisible(false)} />
    : <p>Đã đóng lời chúc</p>;
}

describe('Lời chúc mốc luyện tập', () => {
  it('đọc đúng nhãn và lời chúc của mốc, có aria-live và nút đóng', () => {
    const onDismiss = vi.fn();
    render(
      <I18nProvider>
        <MilestoneCongrats milestone="sessions-5" onDismiss={onDismiss} />
      </I18nProvider>,
    );

    const status = screen.getByRole('status');
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.textContent).toContain('Bạn vừa đạt mốc: 5 buổi luyện');
    expect(status.textContent).toContain('Bạn đã hoàn thành 5 buổi luyện. Đà này rất tốt!');

    fireEvent.click(screen.getByRole('button', { name: 'Đóng lời chúc mừng' }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('biến mất sau khi đóng và không hiện lại trong lần xem đó', () => {
    render(
      <I18nProvider>
        <Harness />
      </I18nProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Đóng lời chúc mừng' }));

    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.getByText('Đã đóng lời chúc')).toBeTruthy();
  });
});
