// Chuyển thời điểm hiện tại sang giờ/ngày địa phương của người dùng (CHAKRA-134).
// Dùng `formatToParts` thay vì đọc chuỗi đã định dạng để không phụ thuộc locale.
export function localClock(timezone: string, now: Date): { hour: number; date: string } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const value = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? '';
  return {
    hour: Number(value('hour')),
    date: `${value('year')}-${value('month')}-${value('day')}`,
  };
}

// Khung gửi 08:00–20:59; ngoài khung là giờ yên tĩnh 21:00–07:59.
export function isSendableHour(hour: number): boolean {
  return Number.isInteger(hour) && hour >= 8 && hour <= 20;
}
