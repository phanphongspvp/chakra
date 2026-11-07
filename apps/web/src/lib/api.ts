// Địa chỉ API. Mặc định '/api' khi web cùng origin với API (dev hoặc VPS); khi web ở
// Cloudflare Pages, build đặt VITE_API_BASE_URL=https://api.<domain>/api.
export function joinApi(base: string, path: string) {
  return `${base.replace(/\/+$/, '')}${path}`;
}

// Biến build rỗng hoặc chỉ có khoảng trắng cũng dùng '/api' như khi không khai báo.
export function resolveApiBaseUrl(configured: string | undefined) {
  const trimmed = configured?.trim();
  return trimmed ? trimmed : '/api';
}

export const apiBaseUrl = resolveApiBaseUrl(import.meta.env.VITE_API_BASE_URL);

export const apiUrl = (path: string) => joinApi(apiBaseUrl, path);
