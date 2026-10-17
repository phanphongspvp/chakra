import { describe, expect, it } from 'vitest';
import { healthResponseSchema } from './index.js';

describe('health response contract', () => {
  it('accepts a healthy response', () => {
    expect(healthResponseSchema.parse({ status: 'ok' })).toEqual({ status: 'ok' });
  });

  it.each([null, {}, { status: 'down' }, { status: true }])('rejects invalid health data: %j', (data) => {
    expect(healthResponseSchema.safeParse(data).success).toBe(false);
  });
});
