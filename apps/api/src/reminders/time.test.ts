import { describe, expect, it } from 'vitest';
import { isSendableHour, localClock } from './time.js';

describe('giờ địa phương cho nhắc học', () => {
  it('đổi UTC sang giờ và ngày của người dùng', () => {
    expect(localClock('Asia/Ho_Chi_Minh', new Date('2026-11-18T02:00:00.000Z'))).toEqual({
      hour: 9, date: '2026-11-18',
    });
    // 18:00 UTC đã là ngày kế tiếp tại Việt Nam.
    expect(localClock('Asia/Ho_Chi_Minh', new Date('2026-11-18T18:00:00.000Z'))).toEqual({
      hour: 1, date: '2026-11-19',
    });
  });

  it('tôn trọng đổi giờ mùa hè ở múi giờ có DST', () => {
    expect(localClock('America/New_York', new Date('2026-07-01T13:00:00.000Z')).hour).toBe(9);
    expect(localClock('America/New_York', new Date('2026-12-01T13:00:00.000Z')).hour).toBe(8);
  });

  it('chỉ cho gửi trong khung 08:00–20:59', () => {
    expect([7, 8, 20, 21].map(isSendableHour)).toEqual([false, true, true, false]);
    expect(isSendableHour(19.5)).toBe(false);
  });
});
