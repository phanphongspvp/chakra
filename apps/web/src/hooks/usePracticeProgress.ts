import { useEffect, useState } from 'react';
import type { PracticeProgress } from '@companion/shared';
import { fetchProgress } from '../lib/conversations';

export type PracticeProgressController = {
  progress: PracticeProgress | null;
  state: 'loading' | 'ready' | 'error';
};

/** Đọc khung tiến bộ thật của người đang đăng nhập; lỗi tải chỉ ẩn gợi ý, không chặn Trang chủ. */
export function usePracticeProgress(): PracticeProgressController {
  const [progress, setProgress] = useState<PracticeProgress | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');

  useEffect(() => {
    const controller = new AbortController();
    void fetchProgress(controller.signal).then((value) => {
      if (controller.signal.aborted) return;
      setProgress(value);
      setState('ready');
    }).catch(() => {
      if (!controller.signal.aborted) setState('error');
    });
    return () => controller.abort();
  }, []);

  return { progress, state };
}
