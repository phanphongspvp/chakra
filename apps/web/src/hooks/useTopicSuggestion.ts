import { useCallback, useEffect, useState } from 'react';
import { topicById, topicIds, type Topic, type TopicId } from '@companion/shared';
import { fetchTodayTopic } from '../lib/conversations';

export type TopicController = {
  topic: Topic | null;
  state: 'loading' | 'ready' | 'error';
  /** Xoay sang chủ đề kế tiếp trong danh sách tĩnh, không gọi AI và không đổi chủ đề gợi ý của ngày. */
  rotate: () => void;
  reload: () => void;
};

/**
 * Chủ đề gợi ý hôm nay do backend chọn theo người dùng và ngày. Người học có thể đổi
 * trước khi bắt đầu; lựa chọn chỉ nằm trong bộ nhớ của phiên, buổi học lưu chủ đề đã chọn.
 */
export function useTopicSuggestion(enabled = true): TopicController {
  const [topicId, setTopicId] = useState<TopicId | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled) {
      // Đăng xuất: bỏ chủ đề của phiên trước để người dùng kế tiếp không thấy lựa chọn cũ.
      setTopicId(null);
      setState('loading');
      return;
    }
    const controller = new AbortController();
    setState('loading');
    void fetchTodayTopic(controller.signal).then((value) => {
      if (!controller.signal.aborted) {
        setTopicId(value.topicId);
        setState('ready');
      }
    }).catch(() => {
      if (!controller.signal.aborted) setState('error');
    });
    return () => controller.abort();
  }, [attempt, enabled]);

  const rotate = useCallback(() => {
    setTopicId((current) => {
      const index = current === null ? -1 : topicIds.indexOf(current);
      return topicIds[(index + 1) % topicIds.length]!;
    });
  }, []);

  return {
    topic: topicById(topicId) ?? null,
    state,
    rotate,
    reload: () => setAttempt((value) => value + 1),
  };
}
