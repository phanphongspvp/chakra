import { useEffect, useState } from 'react';

const DESKTOP_QUERY = '(min-width: 1024px)';

function matchesDesktop() {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia(DESKTOP_QUERY).matches;
}

/**
 * Chọn bố cục desktop (rail trái) hay mobile (header + tab bar).
 * Render một bố cục tại một thời điểm để không có hai bộ điều hướng trùng nhau
 * trong cây truy cập; CSS vẫn ẩn phần còn lại nếu media query đổi giữa chừng.
 */
export function useIsDesktopLayout() {
  const [isDesktop, setIsDesktop] = useState(matchesDesktop);

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia(DESKTOP_QUERY);
    const onChange = () => setIsDesktop(media.matches);
    onChange();
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  return isDesktop;
}
