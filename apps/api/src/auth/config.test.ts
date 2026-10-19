import { describe, expect, it } from 'vitest';
import { authConfig } from './config.js';

describe('nguồn giao diện và cookie', () => {
  it('chỉ cho phép HTTP localhost khi phát triển', () => {
    expect(authConfig({}).secure).toBe(false);
    expect(() => authConfig({ APP_ORIGIN: 'http://example.com' })).toThrow('APP_ORIGIN');
    expect(() => authConfig({ NODE_ENV: 'production' })).toThrow('APP_ORIGIN');
    expect(() => authConfig({ NODE_ENV: 'production', APP_ORIGIN: 'http://localhost:5173' })).toThrow('APP_ORIGIN');
  });
  it('HTTPS production dùng cookie Secure với tiền tố Host', () => {
    expect(authConfig({ NODE_ENV: 'production', APP_ORIGIN: 'https://companion.example' }))
      .toEqual({ origin: 'https://companion.example', secure: true, cookieName: '__Host-chakra-session' });
    expect(() => authConfig({ APP_ORIGIN: 'https://companion.example/path' })).toThrow('APP_ORIGIN');
  });
});
