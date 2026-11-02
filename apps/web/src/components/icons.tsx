type IconProps = { className?: string };

const base = {
  width: 24,
  height: 24,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.7,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
  focusable: 'false',
} as const;

export function HomeIcon({ className }: IconProps) {
  return (
    <svg {...base} className={className}>
      <path d="M3.5 10.5 12 3.5l8.5 7" />
      <path d="M5.5 9.3V20h13V9.3" />
      <path d="M9.8 20v-5.2h4.4V20" />
    </svg>
  );
}

export function MicIcon({ className }: IconProps) {
  return (
    <svg {...base} className={className}>
      <rect x="9" y="3" width="6" height="10" rx="3" />
      <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0" />
      <path d="M12 18v3" />
      <path d="M9 21h6" />
    </svg>
  );
}

export function HistoryIcon({ className }: IconProps) {
  return (
    <svg {...base} className={className}>
      <path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1" />
      <path d="M3.5 4.5V9h4.5" />
      <path d="M12 7.5V12l3 1.8" />
    </svg>
  );
}

export function UserIcon({ className }: IconProps) {
  return (
    <svg {...base} className={className}>
      <circle cx="12" cy="8.2" r="3.6" />
      <path d="M5 20a7 7 0 0 1 14 0" />
    </svg>
  );
}

export function PlayIcon({ className }: IconProps) {
  return (
    <svg {...base} className={className} fill="currentColor" stroke="none">
      <path d="M8 5.5v13l10.5-6.5z" />
    </svg>
  );
}

export function StopIcon({ className }: IconProps) {
  return (
    <svg {...base} className={className} fill="currentColor" stroke="none">
      <rect x="7" y="7" width="10" height="10" rx="1.5" />
    </svg>
  );
}

export function RetryIcon({ className }: IconProps) {
  return (
    <svg {...base} className={className}>
      <path d="M20 11.5a8 8 0 1 1-2.4-6.2" />
      <path d="M20 4.5v5h-5" />
    </svg>
  );
}

export function TrashIcon({ className }: IconProps) {
  return (
    <svg {...base} className={className}>
      <path d="M4.5 7h15" />
      <path d="M9.5 7V4.8h5V7" />
      <path d="M6.5 7 7.4 20h9.2L17.5 7" />
      <path d="M10.3 10.8v5.6M13.7 10.8v5.6" />
    </svg>
  );
}

export function ArrowRightIcon({ className }: IconProps) {
  return (
    <svg {...base} className={className}>
      <path d="M4.5 12h15" />
      <path d="m14 6.5 5.5 5.5-5.5 5.5" />
    </svg>
  );
}

// Biến thể đặc dùng cho mục đang mở ở thanh điều hướng dưới.
export function HomeIconFilled({ className }: IconProps) {
  return (
    <svg {...base} className={className}>
      <path d="M12 3 3 10.6V21h6.2v-5.4h5.6V21H21V10.6z" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function MicIconFilled({ className }: IconProps) {
  return (
    <svg {...base} className={className}>
      <rect x="8.9" y="2.6" width="6.2" height="10.6" rx="3.1" fill="currentColor" stroke="none" />
      <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0" />
      <path d="M12 18v3M9 21h6" />
    </svg>
  );
}

export function HistoryIconFilled({ className }: IconProps) {
  return (
    <svg {...base} className={className}>
      <circle cx="12" cy="12" r="8.6" fill="currentColor" stroke="none" />
      <path d="M12 7.4V12l3.2 1.9" stroke="var(--color-surface)" strokeWidth="1.8" />
    </svg>
  );
}

export function UserIconFilled({ className }: IconProps) {
  return (
    <svg {...base} className={className}>
      <circle cx="12" cy="8.2" r="3.9" fill="currentColor" stroke="none" />
      <path d="M4.6 20.4a7.4 7.4 0 0 1 14.8 0z" fill="currentColor" stroke="none" />
    </svg>
  );
}
