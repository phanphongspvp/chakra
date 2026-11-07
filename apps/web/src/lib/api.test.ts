import { describe, expect, it } from 'vitest';
import { joinApi, resolveApiBaseUrl } from './api';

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

describe('resolveApiBaseUrl', () => {
  it('dùng /api khi biến build không khai báo, rỗng hoặc chỉ có khoảng trắng', () => {
    expect(resolveApiBaseUrl(undefined)).toBe('/api');
    expect(resolveApiBaseUrl('')).toBe('/api');
    expect(resolveApiBaseUrl('   ')).toBe('/api');
  });

  it('giữ origin API riêng và bỏ khoảng trắng thừa', () => {
    expect(resolveApiBaseUrl(' https://api.example.com/api ')).toBe('https://api.example.com/api');
  });
});
