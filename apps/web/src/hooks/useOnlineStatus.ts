import { useEffect, useState } from 'react';
import { isOnline } from '../lib/network';

/** Theo dõi trạng thái mạng để giao diện báo phần nào cần kết nối. */
export function useOnlineStatus() {
  const [online, setOnline] = useState(isOnline);
  useEffect(() => {
    const update = () => setOnline(isOnline());
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    // Đồng bộ lại sau khi gắn: trình duyệt hoặc bài kiểm thử có thể đã đổi trạng thái.
    update();
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  return online;
}
