import { describe, expect, it } from 'vitest';
import { publicApiUrl } from './config.js';

describe('origin API trong link hủy', () => {
  it('giữ /api cho production sau Caddy và bỏ dấu / cuối', () => {
    expect(publicApiUrl('https://api.example/api', true)).toBe('https://api.example/api');
    expect(publicApiUrl('https://api.example/api/', true)).toBe('https://api.example/api');
    expect(publicApiUrl('https://api.example', true)).toBe('https://api.example');
  });

  it('mặc định gọi thẳng API khi phát triển', () => {
    expect(publicApiUrl(undefined, false)).toBe('http://127.0.0.1:3000');
    expect(publicApiUrl('http://127.0.0.1:3000/', false)).toBe('http://127.0.0.1:3000');
  });

  it('từ chối production dùng HTTP, đường dẫn lạ, query hoặc thông tin đăng nhập', () => {
    expect(() => publicApiUrl('http://api.example/api', true)).toThrow();
    expect(() => publicApiUrl('https://api.example/khac', true)).toThrow();
    expect(() => publicApiUrl('https://api.example/api?x=1', true)).toThrow();
    expect(() => publicApiUrl('https://user:pass@api.example/api', true)).toThrow();
    expect(() => publicApiUrl('khong-phai-url', true)).toThrow();
  });
});
