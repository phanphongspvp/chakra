import { describe, expect, it } from 'vitest';
import { pathForScreen, screenFromPath } from './navigation';

describe('ánh xạ màn hình và đường dẫn', () => {
  it('trả đường dẫn cố định cho từng màn hình', () => {
    expect(pathForScreen('home')).toBe('/');
    expect(pathForScreen('practice')).toBe('/practice');
    expect(pathForScreen('history')).toBe('/history');
    expect(pathForScreen('profile')).toBe('/profile');
  });

  it('đọc màn hình từ đường dẫn hợp lệ, kể cả có dấu / ở cuối', () => {
    expect(screenFromPath('/')).toBe('home');
    expect(screenFromPath('/practice')).toBe('practice');
    expect(screenFromPath('/history/')).toBe('history');
    expect(screenFromPath('/profile//')).toBe('profile');
  });

  it('đưa đường dẫn lạ, rỗng hoặc khác hoa thường về Trang chủ', () => {
    expect(screenFromPath('')).toBe('home');
    expect(screenFromPath('/khong-ton-tai')).toBe('home');
    expect(screenFromPath('/History')).toBe('home');
    expect(screenFromPath('/history/buoi-1')).toBe('home');
  });
});
