import { userPreferencesSchema } from '@companion/shared';
import { apiUrl } from './api';

// Lỗi riêng của endpoint tùy chọn; màn Luyện tập xử lý 401/hết mạng giống các lỗi hội thoại.
export class PreferencesRequestError extends Error {
  constructor(public status: number) { super('Không thể lưu tùy chọn.'); }
}

// Chỉ lưu tùy chọn cấp người dùng; không gửi userId, backend lấy từ phiên đăng nhập.
export async function updateUserPreferences(autoDifficulty: boolean, signal: AbortSignal) {
  const response = await fetch(apiUrl('/preferences'), {
    method: 'PATCH', credentials: 'include', cache: 'no-store',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ autoDifficulty }),
    signal: AbortSignal.any([signal, AbortSignal.timeout(7000)]),
  });
  if (!response.ok) throw new PreferencesRequestError(response.status);
  return userPreferencesSchema.parse(await response.json());
}
