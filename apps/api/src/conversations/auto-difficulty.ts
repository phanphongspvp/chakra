import type { Prisma } from '@prisma/client';
import { conversationDifficulties, type ConversationDifficulty } from '@companion/shared';

// Luật tự điều chỉnh độ khó (blueprint 3.3, CHAKRA-131): chỉ nhìn dữ liệu đã lưu của buổi
// hiện tại, không chấm điểm phát âm hay CEFR. Ngưỡng được chốt trong issue #131.
export const autoDifficultyWindow = 5;
export const autoDifficultyMinimumTurns = 3;
export const autoDifficultyHoldTurns = 3;
const shortWords = 2;
const longWords = 12;

export type DifficultySignalTurn = { input: string; status: string };
export type AutoDifficultyOutcome = {
  difficulty: ConversationDifficulty;
  autoAdjustedFrom: ConversationDifficulty | null;
};

const wordCount = (input: string) => input.trim().split(/\s+/).filter(Boolean).length;

// Trả mức kế tiếp khi tín hiệu đủ rõ, hoặc null khi giữ nguyên/thiếu dữ liệu/đã ở biên.
export function autoDifficultySuggestion(
  turns: readonly DifficultySignalTurn[], current: ConversationDifficulty,
): ConversationDifficulty | null {
  if (turns.length < autoDifficultyMinimumTurns) return null;
  const recent = turns.slice(-autoDifficultyWindow);
  const failed = recent.filter((turn) => turn.status === 'failed' || turn.status === 'unknown').length;
  const short = recent.filter((turn) => wordCount(turn.input) <= shortWords).length;
  const long = recent.filter((turn) => wordCount(turn.input) >= longWords).length;

  const index = conversationDifficulties.indexOf(current);
  if (short >= 3 || failed >= 1) return conversationDifficulties[index - 1] ?? null;
  if (failed === 0 && long >= 4) return conversationDifficulties[index + 1] ?? null;
  return null;
}

// Đọc tín hiệu, tôn trọng công tắc và khoảng tạm dừng, rồi lưu mức mới nếu đủ điều kiện.
export async function applyAutoDifficulty(tx: Prisma.TransactionClient, input: {
  sessionId: string;
  current: ConversationDifficulty;
  holdUntil: number | null;
  enabled: boolean;
}): Promise<AutoDifficultyOutcome> {
  const unchanged = { difficulty: input.current, autoAdjustedFrom: null };
  if (!input.enabled) return unchanged;
  const turnCount = await tx.conversationTurn.count({ where: { sessionId: input.sessionId } });
  const held = input.holdUntil !== null && turnCount < input.holdUntil;
  if (turnCount < autoDifficultyMinimumTurns || held) return unchanged;
  const turns = await tx.conversationTurn.findMany({
    where: { sessionId: input.sessionId }, orderBy: { position: 'desc' }, take: autoDifficultyWindow,
    select: { input: true, status: true },
  });
  const suggestion = autoDifficultySuggestion(turns.reverse(), input.current);
  if (!suggestion) return unchanged;
  await tx.conversation.update({
    where: { id: input.sessionId },
    // Lượt hiện tại đã dùng mức mới; khoảng tạm dừng tính từ lượt kế tiếp.
    data: { difficulty: suggestion, autoDifficultyHoldUntil: turnCount + autoDifficultyHoldTurns + 1 },
  });
  return { difficulty: suggestion, autoAdjustedFrom: input.current };
}
