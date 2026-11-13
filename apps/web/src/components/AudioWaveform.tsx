type AudioWaveformProps = {
  /** Biên độ thật đọc từ file âm thanh; `null` khi chưa đọc được. */
  peaks: number[] | null;
  /** Tiến trình phát 0–1. */
  progress: number;
  /** Nhãn cho trình đọc màn hình, ví dụ "Âm thanh 0:09". */
  label: string;
};

const BAR_STEP = 3.6;
const BAR_WIDTH = 2.6;
const WAVE_HEIGHT = 32;

/**
 * Waveform của một lượt AI. Khi chưa có peaks, hiển thị thanh tiến trình đơn giản
 * thay vì vẽ biên độ giả; thời lượng do nơi gọi truyền vào chỉ khi đọc được thật.
 */
export function AudioWaveform({ peaks, progress, label }: AudioWaveformProps) {
  const ratio = Number.isFinite(progress) ? Math.min(1, Math.max(0, progress)) : 0;
  const percent = Math.round(ratio * 100);

  if (!peaks || peaks.length === 0) {
    return (
      <div className="speech-track" role="img" aria-label={label}>
        <span className="speech-track-fill" style={{ width: `${percent}%` }} />
      </div>
    );
  }

  return (
    <svg className="speech-waveform" viewBox={`0 0 ${peaks.length * BAR_STEP} ${WAVE_HEIGHT}`}
      preserveAspectRatio="none" role="img" aria-label={label} focusable="false">
      {peaks.map((peak, index) => {
        const value = Number.isFinite(peak) ? Math.min(1, Math.max(0, peak)) : 0;
        const height = 4 + value * (WAVE_HEIGHT - 4);
        const played = (index + 0.5) / peaks.length <= ratio;
        return <rect key={index} x={index * BAR_STEP} y={(WAVE_HEIGHT - height) / 2} width={BAR_WIDTH} height={height}
          rx={1.3} fill="currentColor" fillOpacity={played ? 1 : 0.3} />;
      })}
    </svg>
  );
}
