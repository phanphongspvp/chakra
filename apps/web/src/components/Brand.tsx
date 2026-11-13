const brandSizes = {
  header: 30,
  rail: 34,
} as const;

export type BrandVariant = keyof typeof brandSizes;

type BrandMarkProps = {
  size: number;
};

/** Logo Chakra: ô vuông mực bo góc với nét chữ C màu giấy. */
export function BrandMark({ size }: BrandMarkProps) {
  return (
    <svg
      className="brand-mark"
      width={size}
      height={size}
      viewBox="0 0 32 32"
      role="presentation"
      focusable="false"
    >
      <rect width="32" height="32" rx="9" className="brand-mark-frame" />
      <path d="M21 11.5a7 7 0 1 0 0 9" className="brand-mark-stroke" />
      <path d="M25 13.5a4.5 4.5 0 0 1 0 5" className="brand-mark-stroke-thin" />
    </svg>
  );
}

type BrandProps = {
  /** Tên hiển thị cạnh logo. Bỏ trống khi logo đứng một mình. */
  title?: string;
  variant?: BrandVariant;
};

export function Brand({ title, variant = 'header' }: BrandProps) {
  return (
    <span className={`brand brand-${variant}`}>
      <BrandMark size={brandSizes[variant]} />
      {title && <span className="brand-title">{title}</span>}
    </span>
  );
}
