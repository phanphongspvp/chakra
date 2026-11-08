---
trigger: glob
globs: "**/apps/web/**"
---

# Quy tắc cho web (PWA)

- Chỉ dùng hợp đồng dữ liệu từ `@companion/shared`; không nhập mã backend (ESLint đã chặn `@companion/api`).
- Không gọi trực tiếp API của nhà cung cấp (AI, giọng nói) từ mã chạy trên trình duyệt; mọi lời gọi đi qua API của dự án.
- Không đưa token, cookie, âm thanh hoặc bản chép lời của người dùng vào nhật ký hay dữ liệu kiểm thử.
- Không xem bản chép lời là bằng chứng chính xác về phát âm.
