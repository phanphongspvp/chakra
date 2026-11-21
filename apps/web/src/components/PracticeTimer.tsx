import { formatDuration } from '../lib/format';
import { useI18n } from '../i18n/useI18n';
import type { PracticeTimerState } from '../hooks/usePracticeTimer';

type PracticeTimerProps = {
  elapsedSeconds: number;
  targetSeconds: number;
  overtimeSeconds: number;
  /** Chỉ hiện phần vượt mốc sau khi người học chọn tiếp tục. */
  continued: boolean;
};

/**
 * Đồng hồ của buổi đang mở. Chỉ hiển thị; mốc thời lượng lấy từ buổi đã lưu trên server
 * và không tự kết thúc hay chặn thao tác.
 */
export function PracticeTimer({ elapsedSeconds, targetSeconds, overtimeSeconds, continued }: PracticeTimerProps) {
  const { t } = useI18n();
  const clock = t('practice.timerClock', {
    elapsed: formatDuration(elapsedSeconds),
    target: formatDuration(targetSeconds),
  });
  return (
    <p className="practice-timer" role="timer">
      <span>{clock}</span>
      {continued && overtimeSeconds > 0 && (
        <>
          {' · '}
          <span className="practice-timer-overtime">{t('practice.timerOvertime', { over: formatDuration(overtimeSeconds) })}</span>
        </>
      )}
    </p>
  );
}

type PracticeTimerAreaProps = {
  timer: PracticeTimerState;
  visible: boolean;
  recording: boolean;
  audioBusy: boolean;
  locked: boolean;
  /** Buổi chưa có lượt trả lời: băng nhắc không mời kết thúc (CHAKRA-144). */
  canEnd: boolean;
  onEnd: () => void;
};

/**
 * Khu vực đồng hồ ngay dưới đầu màn. Khi tới mốc, băng nhắc xuất hiện nhưng không chặn thao tác;
 * đang ghi âm hoặc đang tải bản ghi thì hoãn nhắc tới khi lượt kết thúc.
 */
export function PracticeTimerArea({ timer, visible, recording, audioBusy, locked, canEnd, onEnd }: PracticeTimerAreaProps) {
  if (!visible || locked) return null;
  const deferred = recording || audioBusy;
  const reminder = timer.reached && !timer.continued && !deferred;
  return (
    <div className="practice-timer-area">
      <PracticeTimer elapsedSeconds={timer.elapsedSeconds} targetSeconds={timer.targetSeconds}
        overtimeSeconds={timer.overtimeSeconds} continued={timer.continued} />
      {reminder && (
        <PracticeTimerReminder targetSeconds={timer.targetSeconds} canEnd={canEnd}
          onContinue={timer.continuePractice} onEnd={onEnd} />
      )}
    </div>
  );
}

type PracticeTimerReminderProps = {
  targetSeconds: number;
  canEnd: boolean;
  onContinue: () => void;
  onEnd: () => void;
};

/**
 * Băng nhắc khi tới mốc thời lượng: không phải modal, không tự kết thúc buổi.
 * Người học chọn tiếp tục hoặc dùng lại luồng kết thúc hiện có.
 */
export function PracticeTimerReminder({ targetSeconds, canEnd, onContinue, onEnd }: PracticeTimerReminderProps) {
  const { t } = useI18n();
  return (
    <div className="practice-timer-reminder">
      <p className="practice-timer-reminder-copy" role="status">
        {t('practice.timerReached', { target: formatDuration(targetSeconds) })}
      </p>
      <div className="practice-timer-reminder-actions">
        <button type="button" className="button button-primary button-compact" onClick={onContinue}>
          {t('practice.timerContinue')}
        </button>
        {canEnd && (
          <button type="button" className="button button-secondary button-compact" onClick={onEnd}>
            {t('practice.endShort')}
          </button>
        )}
      </div>
    </div>
  );
}
