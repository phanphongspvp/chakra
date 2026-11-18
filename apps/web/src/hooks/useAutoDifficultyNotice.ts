import { useState, type Dispatch, type SetStateAction } from 'react';
import type { Conversation, ConversationDifficulty, ConversationListItem, SendTurnResponse } from '@companion/shared';
import type { AutoDifficultyChange } from '../components/DifficultyControl';

type SessionOption = ConversationListItem & { number: number };
type Args = {
  setConversation: Dispatch<SetStateAction<Conversation | null>>;
  setSessions: Dispatch<SetStateAction<SessionOption[]>>;
  /** Đổi mức qua API; lựa chọn thủ công cũng tạm dừng tự điều chỉnh ở backend. */
  undo: (difficulty: ConversationDifficulty) => void;
};

/**
 * Ghi lượt mới kèm mức độ khó đã dùng và giữ thông báo của lần tự đổi gần nhất (CHAKRA-131).
 * Thông báo chỉ thuộc lượt vừa trả lời; đổi buổi hoặc hoàn tác thì xóa.
 */
export function useAutoDifficultyNotice({ setConversation, setSessions, undo }: Args) {
  const [autoAdjusted, setAutoAdjusted] = useState<AutoDifficultyChange | null>(null);

  function applyTurnResult(sessionId: string, result: SendTurnResponse) {
    const difficulty = result.difficulty;
    setConversation((current) => {
      if (!current || current.id !== sessionId) return current;
      const exists = current.turns.some((item) => item.turnId === result.turnId);
      const turns = exists
        ? current.turns.map((item) => item.turnId === result.turnId ? result : item)
        : [...current.turns, result];
      return { ...current, turns, ...(difficulty ? { difficulty } : {}) };
    });
    if (difficulty) {
      setSessions((current) => current.map((item) => item.id === sessionId ? { ...item, difficulty } : item));
    }
    setAutoAdjusted(difficulty && result.autoAdjustedFrom ? { from: result.autoAdjustedFrom, to: difficulty } : null);
  }

  function undoAutoAdjust() {
    if (!autoAdjusted) return;
    undo(autoAdjusted.from);
    setAutoAdjusted(null);
  }

  return { autoAdjusted, applyTurnResult, undoAutoAdjust, clear: () => setAutoAdjusted(null) };
}
