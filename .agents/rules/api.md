---
trigger: glob
globs: "**/apps/api/**"
---

# Quy tắc cho API

- Đặt nghiệp vụ ngoài hàm xử lý HTTP (`routes.ts` chỉ nhận yêu cầu, gọi `service.ts`, trả phản hồi).
- Kiểm tra dữ liệu vào tại ranh giới hệ thống; Zod là lựa chọn mặc định.
- Mọi thao tác đọc/ghi sau đăng nhập phải kiểm tra tài nguyên thuộc đúng người dùng.
- Gọi SDK của nhà cung cấp phải nằm sau lớp chuyển đổi riêng (xem `conversations/provider.ts`).
- Không tự động thử lại thao tác có thể tạo kết quả trùng hoặc phát sinh phí nếu chưa có cơ chế chống xử lý trùng.
- Kiểm thử không gọi AI thật có tính phí; dùng phản hồi giả lập.
