import type { PracticeProgress } from '@companion/shared';
import type { TranslationKey } from '../i18n/dictionary';

/**
 * Mốc luyện tập nhỏ (blueprint 3.2): đếm từ dữ liệu đã lưu, không phải XP,
 * streak, bảng xếp hạng hay kết luận trình độ CEFR.
 */
export const milestones = [
  { id: 'first-session', kind: 'sessions', threshold: 1 },
  { id: 'sessions-5', kind: 'sessions', threshold: 5 },
  { id: 'sessions-10', kind: 'sessions', threshold: 10 },
  { id: 'days-3', kind: 'days', threshold: 3 },
  { id: 'days-7', kind: 'days', threshold: 7 },
] as const;

export type MilestoneId = (typeof milestones)[number]['id'];

/** Nhãn và lời chúc của từng mốc; Lịch sử dùng nhãn, màn nhận xét dùng cả hai. */
export const milestoneTextKeys: Record<MilestoneId, { label: TranslationKey; message: TranslationKey }> = {
  'first-session': { label: 'milestone.first-session.label', message: 'milestone.first-session.message' },
  'sessions-5': { label: 'milestone.sessions-5.label', message: 'milestone.sessions-5.message' },
  'sessions-10': { label: 'milestone.sessions-10.label', message: 'milestone.sessions-10.message' },
  'days-3': { label: 'milestone.days-3.label', message: 'milestone.days-3.message' },
  'days-7': { label: 'milestone.days-7.label', message: 'milestone.days-7.message' },
};

type Milestone = (typeof milestones)[number];

function valueFor(progress: PracticeProgress, milestone: Milestone) {
  return milestone.kind === 'sessions' ? progress.endedSessions : progress.practiceDays;
}

/** Mốc đã đạt, theo thứ tự tăng dần; mốc chưa tới ngưỡng không xuất hiện. */
export function reachedMilestones(progress: PracticeProgress): MilestoneId[] {
  return milestones.filter((milestone) => valueFor(progress, milestone) >= milestone.threshold).map((milestone) => milestone.id);
}

// Vừa kết thúc một buổi nên ưu tiên mốc theo số buổi; trong cùng loại lấy ngưỡng cao nhất.
// Chỉ chúc một mốc tại một thời điểm để không chồng lên màn nhận xét cuối buổi.
const celebrationOrder: readonly MilestoneId[] = ['sessions-10', 'sessions-5', 'first-session', 'days-7', 'days-3'];

export function celebrationFor(progress: PracticeProgress, seen: readonly MilestoneId[]): MilestoneId | null {
  const reached = new Set(reachedMilestones(progress));
  return celebrationOrder.find((id) => reached.has(id) && !seen.includes(id)) ?? null;
}

export function seenMilestonesStorageKey(userId: string) {
  return `chakra.milestonesSeen.${userId}`;
}

type ReadableStorage = { getItem(key: string): string | null };
type WritableStorage = { setItem(key: string, value: string): void };

function isMilestoneId(value: unknown): value is MilestoneId {
  return milestones.some((milestone) => milestone.id === value);
}

/** Trạng thái "đã xem" chỉ nằm trên trình duyệt, tách theo người dùng; không phải dữ liệu học tập. */
export function readSeenMilestones(storage: ReadableStorage | null, userId: string): MilestoneId[] {
  if (!storage) return [];
  try {
    const parsed: unknown = JSON.parse(storage.getItem(seenMilestonesStorageKey(userId)) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter(isMilestoneId) : [];
  } catch {
    // Dữ liệu hỏng hoặc trình duyệt chặn localStorage: coi như chưa xem mốc nào.
    return [];
  }
}

export function markMilestonesSeen(storage: (ReadableStorage & WritableStorage) | null, userId: string, ids: readonly MilestoneId[]) {
  if (!storage) return;
  try {
    const merged = new Set([...readSeenMilestones(storage, userId), ...ids]);
    storage.setItem(seenMilestonesStorageKey(userId), JSON.stringify([...merged]));
  } catch {
    // Không lưu được thì chỉ ảnh hưởng lời chúc, không chặn người học.
  }
}
