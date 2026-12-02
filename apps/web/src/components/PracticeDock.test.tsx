import { fireEvent, render, screen } from '@testing-library/react';
import type { Conversation } from '@companion/shared';
import { describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider';
import type { Recording } from '../lib/audio-recorder';
import { PracticeDock } from './PracticeDock';
import { voicePhaseOf, type VoicePhase } from '../screens/practice-view';

const conversation: Conversation = {
  id: '00000000-0000-4000-8000-000000000015',
  createdAt: '2026-10-21T00:00:00.000Z',
  topic: 'ordering-coffee',
  topicTitle: 'Ordering coffee',
  endedAt: null,
  durationMinutes: 5,
  level: 'A1',
  turns: [],
  feedback: null,
  note: null,
};

const recording: Recording = {
  mimeType: 'audio/webm',
  done: Promise.resolve(null),
  stop: vi.fn(),
  cancel: vi.fn(),
};

function renderDock(overrides: Partial<Parameters<typeof PracticeDock>[0]> = {}) {
  render(
    <I18nProvider>
      <PracticeDock conversation={conversation} locked={false} variant="mobile" message={null} input=""
        pending={false} busy={false} textDisabled={false} submitDisabled={false} offline={false}
        recording={null} seconds={0} audioBusy={false} pendingAudio={null} audioError={null} micError={null}
        onChangeInput={vi.fn()} onSubmit={vi.fn()} onNoteChange={vi.fn()} onStart={vi.fn()} onStop={vi.fn()}
        onCancel={vi.fn()} onResend={vi.fn()} onDiscard={vi.fn()} onCancelUpload={vi.fn()} {...overrides} />
    </I18nProvider>,
  );
}

// Trạng thái đang bận hoặc lỗi phải nhìn thấy được, kể cả khi người dùng đã thu gọn từ trước.
const busyStates: Array<[string, Partial<Parameters<typeof PracticeDock>[0]>]> = [
  ['đang ghi âm', { recording, seconds: 3 }],
  ['đang tải bản ghi', { audioBusy: true }],
  ['có bản ghi chờ gửi', {
    pendingAudio: { turnId: '00000000-0000-4000-8000-000000000016', blob: new Blob(['a'], { type: 'audio/webm' }), seconds: 3 },
  }],
  ['lỗi micro', { micError: 'denied' }],
  ['có lỗi âm thanh', { audioError: 'practice.audioDiscarded' }],
  ['có cảnh báo thao tác', { message: 'practice.offline' }],
];

describe('bảng nhập luyện nói', () => {
  it.each(busyStates)('tự mở rộng và ẩn nút thu gọn khi %s', (_label, overrides) => {
    window.localStorage.setItem('chakra.practice-dock-collapsed', '1');
    renderDock(overrides);

    expect(screen.getByLabelText('Tin nhắn tiếng Anh')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Thu gọn bảng nhập' })).toBeNull();
  });

  it('thanh thu gọn vẫn bấm mic để bắt đầu ghi âm', () => {
    window.localStorage.setItem('chakra.practice-dock-collapsed', '1');
    const onStart = vi.fn();
    renderDock({ onStart });

    expect(screen.queryByLabelText('Tin nhắn tiếng Anh')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Nhấn để nói' }));
    expect(onStart).toHaveBeenCalledTimes(1);
  });

  it.each<[VoicePhase, string]>([
    ['ready', 'Sẵn sàng nói'],
    ['listening', 'Đang nghe…'],
    ['thinking', 'Đang suy nghĩ…'],
    ['speaking', 'AI đang nói'],
    ['error', 'Cần kiểm tra lỗi'],
    ['offline', 'Đang ngoại tuyến'],
  ])('hiển thị đúng thanh trạng thái giọng nói cho mức %s', (voicePhase, expectedText) => {
    window.localStorage.removeItem('chakra.practice-dock-collapsed');
    renderDock({ voicePhase });

    const bar = screen.getByRole('status', { name: 'Trạng thái giọng nói' });
    expect(bar.textContent).toBe(expectedText);
  });

  it('voicePhaseOf ưu tiên đúng các trạng thái giọng nói', () => {
    const base = { online: true, recording: false, audioBusy: false, busy: false, pending: false, speech: null, errors: [] as unknown[] };
    expect(voicePhaseOf(base)).toBe('ready');
    expect(voicePhaseOf({ ...base, online: false, recording: true })).toBe('offline');
    expect(voicePhaseOf({ ...base, recording: true, errors: ['denied'] })).toBe('listening');
    expect(voicePhaseOf({ ...base, audioBusy: true })).toBe('thinking');
    expect(voicePhaseOf({ ...base, speech: { state: 'playing' } })).toBe('speaking');
    expect(voicePhaseOf({ ...base, errors: ['denied'] })).toBe('error');
  });
});
