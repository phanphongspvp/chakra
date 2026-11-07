// Địa chỉ API. Mặc định '/api' khi web cùng origin với API (dev hoặc VPS); khi web ở
// Cloudflare Pages, build đặt VITE_API_BASE_URL=https://api.<domain>/api.
export function joinApi(base: string, path: string) {
  return `${base.replace(/\/+$/, '')}${path}`;
}

export const apiBaseUrl = import.meta.env.VITE_API_BASE_URL ?? '/api';

export const apiUrl = (path: string) => joinApi(apiBaseUrl, path);
