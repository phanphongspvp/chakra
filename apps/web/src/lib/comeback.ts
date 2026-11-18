import type { ConversationListItem, PracticeProgress, Topic } from '@companion/shared';

/** Số ngày nghỉ tối thiểu trước khi gợi ý buổi quay lại (blueprint 3.1). */
export const comebackThresholdDays = 3;
const dayMs = 86_400_000;

// Tính theo ngày UTC giống `GET /progress` để không lệch múi giờ giữa máy chủ và trình duyệt.
export function utcDayNumber(value: string | Date) {
  const time = typeof value === 'string' ? Date.parse(value) : value.getTime();
  return Math.floor(time / dayMs);
}

/** Chỉ gợi ý khi đã có lần luyện trước đó và đã nghỉ đủ ngưỡng ngày. */
export function shouldOfferComeback(progress: PracticeProgress | null, now: Date) {
  if (!progress?.lastPracticedAt) return false;
  return utcDayNumber(now) - utcDayNumber(progress.lastPracticedAt) >= comebackThresholdDays;
}

/** Chủ đề quen thuộc cho buổi quay lại: buổi gần nhất, rồi chủ đề hôm nay. */
export function comebackTopic(items: ConversationListItem[], todayTopic: Topic | null) {
  const last = items[0];
  // Buổi cũ có thể thiếu tiêu đề đã lưu; khi đó dùng chủ đề hôm nay thay vì hiện mã chủ đề.
  if (last?.topic && last.topicTitle) return { id: last.topic, title: last.topicTitle };
  if (todayTopic) return { id: todayTopic.id, title: todayTopic.title };
  return null;
}

type ComebackOfferInput = {
  progress: PracticeProgress | null;
  progressState: 'loading' | 'ready' | 'error';
  listState: 'loading' | 'ready' | 'error';
  items: ConversationListItem[];
  todayTopic: Topic | null;
  skipped: boolean;
  now: Date;
};

/** Một chỗ duy nhất quyết định thẻ quay lại có hiện không, để Trang chủ không tự ghép điều kiện. */
export function comebackOffer(input: ComebackOfferInput) {
  if (input.progressState !== 'ready' || input.listState !== 'ready' || input.skipped) return null;
  if (!shouldOfferComeback(input.progress, input.now)) return null;
  return comebackTopic(input.items, input.todayTopic);
}

// Lựa chọn "bỏ qua hôm nay" chỉ nằm trên trình duyệt, không phải dữ liệu học tập.
export const comebackSkipStorageKey = 'chakra.comebackSkippedOn';
type ReadableStorage = { getItem(key: string): string | null };
type WritableStorage = { setItem(key: string, value: string): void };

export function isComebackSkipped(storage: ReadableStorage | null, now: Date) {
  if (!storage) return false;
  try {
    return storage.getItem(comebackSkipStorageKey) === String(utcDayNumber(now));
  } catch {
    // Trình duyệt chặn localStorage: coi như chưa bỏ qua, thẻ vẫn dùng được.
    return false;
  }
}

export function skipComebackToday(storage: WritableStorage | null, now: Date) {
  if (!storage) return;
  try {
    storage.setItem(comebackSkipStorageKey, String(utcDayNumber(now)));
  } catch {
    // Không lưu được thì chỉ ẩn trong lần hiện tại; không chặn người học.
  }
}
