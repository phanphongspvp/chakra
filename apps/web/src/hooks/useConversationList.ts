import { useEffect, useRef, useState } from 'react';
import type { ConversationListItem } from '@companion/shared';
import { listConversations } from '../lib/conversations';

export type ConversationListController = {
  items: ConversationListItem[];
  total: number;
  state: 'loading' | 'ready' | 'error';
  nextCursor: string | null;
  loadingMore: boolean;
  loadMoreError: boolean;
  loadMore: () => void;
  reload: () => void;
};

type Options = {
  /** Số buổi mỗi trang. Trang chủ chỉ cần vài buổi gần nhất. */
  limit?: number;
};

/**
 * Danh sách buổi luyện thật từ API, có phân trang bằng con trỏ. Trang chủ và
 * Lịch sử dùng chung hook này; mỗi lần chuyển màn hình sẽ đọc lại trang đầu.
 */
export function useConversationList(options: Options = {}): ConversationListController {
  const limit = options.limit ?? 20;
  const [items, setItems] = useState<ConversationListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const moreController = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setState('loading');
    setLoadMoreError(false);
    void listConversations(controller.signal, { limit }).then((page) => {
      if (!controller.signal.aborted) {
        setItems(page.items);
        setTotal(page.total);
        setNextCursor(page.nextCursor);
        setState('ready');
      }
    }).catch(() => {
      if (!controller.signal.aborted) setState('error');
    });
    return () => {
      controller.abort();
      moreController.current?.abort();
    };
  }, [attempt, limit]);

  function loadMore() {
    if (!nextCursor || loadingMore || state !== 'ready') return;
    moreController.current?.abort();
    const controller = new AbortController();
    moreController.current = controller;
    setLoadingMore(true);
    setLoadMoreError(false);
    // Đọc tiếp từ con trỏ của trang cuối; chỉ nối thêm buổi chưa có để tránh trùng.
    void listConversations(controller.signal, { limit, cursor: nextCursor }).then((page) => {
      if (controller.signal.aborted) return;
      setItems((current) => {
        const seen = new Set(current.map((item) => item.id));
        return [...current, ...page.items.filter((item) => !seen.has(item.id))];
      });
      setTotal(page.total);
      setNextCursor(page.nextCursor);
      setLoadingMore(false);
    }).catch(() => {
      if (!controller.signal.aborted) {
        setLoadingMore(false);
        setLoadMoreError(true);
      }
    });
  }

  return {
    items, total, state, nextCursor, loadingMore, loadMoreError, loadMore,
    reload: () => setAttempt((value) => value + 1),
  };
}
