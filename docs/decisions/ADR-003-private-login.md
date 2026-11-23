# ADR-003 — Đăng nhập riêng và sở hữu dữ liệu

**Trạng thái:** Phương án tên tài khoản + mật khẩu được người dùng chọn trong phiên triển khai CHAKRA-10; chi tiết triển khai chờ review. Không đổi trạng thái các ADR trước. Từ CHAKRA-148, phần “không mở đăng ký công khai” được thay bằng [ADR-013](ADR-013-public-registration.md); phần phiên, cookie, CSRF và sở hữu dữ liệu ở đây vẫn giữ nguyên.

## Phương án

- Chủ hệ thống dùng CLI nội bộ cấp tài khoản hoặc vô hiệu hóa. Không có API đăng ký hay quản trị công khai. Tên tài khoản gồm 3–32 ký tự thường, số, dấu chấm, gạch dưới hoặc gạch ngang; không cần email/dịch vụ ngoài.
- Mật khẩu 15–128 ký tự, băm bằng Argon2id qua `@node-rs/argon2`: bộ nhớ 19 MiB, 2 vòng, song song 1. CLI nhận mật khẩu qua stdin, không qua đối số lệnh. Tài khoản không tồn tại vẫn chạy kiểm tra hash giả để tránh đường tắt theo tên tài khoản.
- Phiên có token ngẫu nhiên 256 bit, PostgreSQL chỉ lưu SHA-256 của token, thời hạn tuyệt đối 8 giờ. Cookie `HttpOnly`, `SameSite=Strict`, không có Domain, Path `/`; HTTPS dùng `Secure` và tiền tố `__Host-`. Chỉ localhost phát triển được HTTP. `APP_ORIGIN` xác định duy nhất nguồn giao diện tin cậy; production bắt buộc khai báo HTTPS.
- POST phải có Origin khớp chính xác `APP_ORIGIN` và Content-Type JSON, kể cả đăng nhập/đăng xuất. Không bật CORS. Giới hạn đăng nhập 5 lần/phút/IP bằng `@fastify/rate-limit`; chưa tin header proxy do client gửi. Khi triển khai Caddy cần cấu hình proxy tin cậy riêng; không thêm vào issue này.
- Mọi API trừ GET `/health` và POST `/auth/login` yêu cầu phiên hợp lệ. GET `/auth/me` chỉ trả id/tên/thời điểm tạo của chính người trong phiên, cùng thời điểm phiên hết hạn để giao diện xóa dữ liệu đúng hạn. Không nhận định danh chủ sở hữu từ client, không có API liệt kê hay đọc tài khoản khác.
- Đăng nhập luôn sinh token mới; phiên hiện tại trên trình duyệt được thay thế. Đăng xuất xóa phiên phía máy chủ. Mỗi yêu cầu đọc phiên đều JOIN tài khoản đang hoạt động nên vô hiệu hóa có hiệu lực ngay. Phiên hết hạn được dọn khi đăng nhập; không cần hàng đợi.
- Tất cả phản hồi có `Cache-Control: no-store`; log yêu cầu bỏ URL query và che cookie/header xác thực. Lỗi nội bộ dùng thông báo cố định, không ghi SQL hoặc dữ liệu đăng nhập.

## Dữ liệu và kiểm chứng

Migration mới thêm `user_accounts` (liên kết UUID người dùng hiện có) và `auth_sessions`. Không sửa migration #8; dữ liệu cũ chưa được cấp tài khoản vẫn giữ nguyên. CLI có thể cấp thông tin đăng nhập cho UUID cũ để giữ liên kết dữ liệu. Vô hiệu hóa không xóa người dùng. Không có quyền quản trị xem dữ liệu người khác trong API.

Kiểm thử trên PostgreSQL tạm dùng hai tài khoản giả A/B, bao phủ phiên giả/hết hạn/thu hồi, giả mạo định danh, CSRF, giới hạn thử và nâng cấp từ schema #8. Giao diện kiểm tra phiên khi tải, khi quay lại tab và khi tới hạn; lỗi xác thực xóa thông tin riêng tư. Không lưu token hoặc hồ sơ vào localStorage.

Tham khảo: [OWASP Password Storage](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html), [OWASP Session Management](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html), [OWASP CSRF Prevention](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html).
