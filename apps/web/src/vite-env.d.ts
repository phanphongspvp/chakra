/// <reference types="vite/client" />

interface ImportMetaEnv {
  // Đặt khi web deploy ở origin khác API (Cloudflare Pages), ví dụ https://api.example.com/api.
  // Để trống thì web gọi /api cùng origin (dev và VPS).
  readonly VITE_API_BASE_URL?: string;
}
