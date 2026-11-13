import { useEffect, useRef, useState } from 'react';
import { fetchProgress } from '../lib/conversations';
import { celebrationFor, markMilestonesSeen, readSeenMilestones, reachedMilestones, type MilestoneId } from '../lib/milestones';

/**
 * Chúc một mốc mới đúng lúc buổi vừa kết thúc. Chỉ theo dõi chuyển trạng thái của
 * cùng một buổi, nên mở lại buổi cũ không hiện lời chúc. Đã xem lưu theo người dùng.
 */
export function useMilestoneCelebration(userId: string | undefined, conversationId: string | null, ended: boolean) {
  const [milestone, setMilestone] = useState<MilestoneId | null>(null);
  const previous = useRef({ id: conversationId, ended });

  useEffect(() => {
    const sameConversation = conversationId === previous.current.id;
    if (!sameConversation) setMilestone(null);
    const justEnded = sameConversation && !previous.current.ended && ended;
    previous.current = { id: conversationId, ended };
    if (!justEnded || !userId) return;

    const controller = new AbortController();
    void (async () => {
      try {
        const progress = await fetchProgress(controller.signal);
        if (controller.signal.aborted) return;
        const next = celebrationFor(progress, readSeenMilestones(window.localStorage, userId));
        if (!next) return;
        markMilestonesSeen(window.localStorage, userId, reachedMilestones(progress));
        setMilestone(next);
      } catch {
        // Không tải được tiến bộ hoặc trình duyệt chặn localStorage: bỏ qua lời chúc, không chặn kết thúc buổi.
      }
    })();
    return () => controller.abort();
  }, [conversationId, ended, userId]);

  return { milestone, dismiss: () => setMilestone(null) };
}
