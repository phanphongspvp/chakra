type BrandProps = {
  /** Tiêu đề hiển thị cạnh logo, khác nhau giữa app shell và màn hình đăng nhập. */
  title: string;
};

export function Brand({ title }: BrandProps) {
  return (
    <div className="brand">
      <span className="brand-mark" aria-hidden="true">a</span>
      <span className="brand-copy">
        <span className="brand-kicker">Speaking Companion</span>
        <span className="brand-title">{title}</span>
      </span>
    </div>
  );
}
