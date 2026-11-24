import type { Dispatch, SetStateAction } from 'react';
import type { Conversation, SendTurnResponse } from '@companion/shared';

type Args = {
  setConversation: Dispatch<SetStateAction<Conversation | null>>;
};

/**
 * Ghi lượt mới vào buổi đang mở (CHAKRA-149). Mức CEFR chỉ đổi khi người học chọn qua
 * `PATCH .../level`, nên phản hồi của lượt cũ không được ghi đè mức mới đang chọn.
 */
export function useTurnResult({ setConversation }: Args) {
  function applyTurnResult(sessionId: string, result: SendTurnResponse) {
    setConversation((current) => {
      if (!current || current.id !== sessionId) return current;
      const exists = current.turns.some((item) => item.turnId === result.turnId);
      const turns = exists
        ? current.turns.map((item) => item.turnId === result.turnId ? result : item)
        : [...current.turns, result];
      return { ...current, turns };
    });
  }

  return { applyTurnResult };
}
