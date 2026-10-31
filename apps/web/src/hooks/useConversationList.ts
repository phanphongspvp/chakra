import { useEffect, useState } from 'react';
import type { ConversationSummary } from '@companion/shared';
import { listConversations } from '../lib/conversations';

export type ConversationListController = {
  items: ConversationSummary[];
  state: 'loading' | 'ready' | 'error';
  reload: () => void;
};

/**
 * Danh sách buổi luyện thật từ API. Trang chủ và Lịch sử dùng chung hook này;
 * mỗi lần chuyển màn hình sẽ đọc lại để thấy buổi vừa tạo.
 */
export function useConversationList(): ConversationListController {
  const [items, setItems] = useState<ConversationSummary[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setState('loading');
    void listConversations(controller.signal).then((value) => {
      if (!controller.signal.aborted) {
        setItems(value);
        setState('ready');
      }
    }).catch(() => {
      if (!controller.signal.aborted) setState('error');
    });
    return () => controller.abort();
  }, [attempt]);

  return { items, state, reload: () => setAttempt((value) => value + 1) };
}
