import { describe, expect, it } from 'vitest';
import { joinApi } from './api';

describe('joinApi', () => {
  it('giữ mặc định /api khi build cùng origin', () => {
    expect(joinApi('/api', '/auth/me')).toBe('/api/auth/me');
  });

  it('dùng origin API riêng và bỏ dấu / cuối', () => {
    expect(joinApi('https://api.example.com/api/', '/conversations')).toBe('https://api.example.com/api/conversations');
  });

  it('không nhân đôi dấu / giữa base và path', () => {
    expect(joinApi('/api', '/')).toBe('/api/');
  });
});
