---
trigger: glob
globs: "**/packages/shared/**"
---

# Quy tắc cho gói dùng chung

- Phải hoạt động độc lập với nền tảng: không nhập `@companion/api`, `@companion/web` hay `node:*` (ESLint đã chặn).
- Không gây tác dụng phụ khi được nạp.
- Thay đổi hợp đồng ở đây ảnh hưởng cả web và API: chạy `pnpm typecheck` và `pnpm test` từ thư mục gốc.
- Sau khi sửa, `pnpm --filter @companion/shared build` để web và API thấy bản mới.
