# ADR-013 — Đăng ký công khai bằng email + OTP và đăng nhập Google

**Trạng thái:** Hướng đã được chủ dự án duyệt trong phiên CHAKRA-148 ngày 21/11/2026; luồng đăng ký được chủ dự án đổi ngày 23/11/2026 (email trước, mật khẩu sau khi OTP đúng). Đợt 1 đã triển khai, **chờ review**. Đợt 2 (Google OAuth và liên kết tài khoản) chưa triển khai.

## Bối cảnh

Blueprint 4.2 và ADR-003 chốt **không mở đăng ký công khai**: chủ hệ thống cấp tài khoản bằng CLI. Yêu cầu CHAKRA-148 đảo quyết định đó để người dùng tự tạo tài khoản, bỏ phụ thuộc cấp tay và dùng email đã xác minh cho nhắc học. Đây là thay đổi sản phẩm đã được chủ dự án duyệt trước khi triển khai.

## Quyết định

### Phạm vi tài khoản

- Đăng ký công khai **mở vĩnh viễn**, không có cờ bật/tắt.
- **Chỉ nhận email `@gmail.com`** (chủ dự án chốt ngày 21/11/2026). Không nhận `@googlemail.com` hay tên miền khác.
- Hai cách đăng nhập: email + mật khẩu đã đăng ký, và Google OAuth (đợt 2).
- Tài khoản CLI cũ giữ nguyên UUID, dữ liệu học và đăng nhập bằng tên tài khoản; đây là đường dự phòng khi chưa có đặt lại mật khẩu.

### Luồng đăng ký (chốt ngày 23/11/2026)

1. **Email:** người dùng chỉ nhập email `@gmail.com`. Nếu email đã có tài khoản (kể cả tài khoản CLI đang dùng email đó cho nhắc học), API trả `409` kèm thông báo **“Email này đã được đăng ký. Vui lòng dùng email khác.”** Nếu chưa có, tạo bản chờ và gửi mã OTP.
2. **OTP:** nhập mã 6 chữ số. Mã đúng trả một **token xác minh** ngắn hạn; **chưa tạo tài khoản, chưa đặt cookie phiên, chưa có mật khẩu**.
3. **Mật khẩu:** nhập mật khẩu, nhập lại mật khẩu và đồng ý điều khoản/quyền riêng tư. Token xác minh + mật khẩu + đồng ý mới tạo `users` + `user_accounts`, đánh dấu email đã xác minh, lưu mốc đồng ý và tạo phiên.

Việc đặt mật khẩu sau OTP loại bỏ hẳn đường chiếm tài khoản cũ: bản chờ **không lưu mật khẩu**, nên người biết email không thể đặt mật khẩu trước rồi để chủ hộp thư xác minh bằng mã gửi tới email.

### Email đã đăng ký và chống dò

- Theo yêu cầu sản phẩm ngày 23/11/2026, API **chủ động thông báo email đã có tài khoản** để người dùng chọn email khác. Điều này thay thế quy tắc chống dò email của AC-06 ban đầu: người dùng chấp nhận để lộ việc một email đã đăng ký, đổi lại thông báo rõ ràng và luồng đơn giản hơn.
- Giới hạn theo IP vẫn giữ để chặn dò hàng loạt: đăng ký 5/phút, gửi lại 3/phút, xác minh 10/phút, hoàn tất 5/phút; đăng nhập 5/phút theo ADR-003.
- Bộ đếm theo email vẫn dùng để chặn gửi thư hàng loạt: đăng ký/gửi lại chờ 60 giây, tối đa 3 lần/giờ/email.

### OTP và token xác minh

- Mã 6 chữ số, hiệu lực 10 phút, dùng một lần, tối đa 5 lần nhập sai; sai quá số lần thì xoá bản chờ và phải bắt đầu lại.
- Token xác minh 256 bit, chỉ trả một lần cho trình duyệt, **chỉ lưu SHA-256** trong `pending_registrations.verification_token_hash`; hiệu lực 10 phút, dùng một lần. Token không lưu trong `localStorage`; chỉ giữ trong bộ nhớ màn hình đăng ký.
- Gửi lại hoặc đăng ký lại khi chưa xác minh sẽ cấp mã mới và huỷ token cũ. Khi đã xác minh, yêu cầu **đăng ký lặp** không gửi thêm và **không phá token** đang chờ đặt mật khẩu; **Gửi lại mã** là hành động rõ ràng nên luôn cấp mã mới và huỷ token cũ, để phục hồi khi tải lại trang làm mất token trong bộ nhớ.
- Bản chờ và bộ đếm cũ hơn 24 giờ được dọn theo giờ khi có yêu cầu, để bảng không tăng vô hạn.

### Thư OTP

- Đi qua lớp email dùng chung (`apps/api/src/email/`), dùng chung `EMAIL_PROVIDER`, `RESEND_API_KEY`, `REMINDER_FROM`; **không** gắn `List-Unsubscribe` vì đây không phải thư nhắc học.
- Nội dung chỉ có mã, thời hạn và câu bỏ qua nếu không yêu cầu; không có dữ liệu học tập hay mật khẩu.

### Quyền riêng tư

- Checkbox đồng ý điều khoản/quyền riêng tư đặt ở **bước mật khẩu**, ngay trước khi tạo tài khoản; mốc đồng ý lưu ở `user_accounts.terms_accepted_at`.
- Log không chứa email, mật khẩu, mã OTP hay token. Lỗi gửi thư chỉ ghi thông báo chung.

### Đợt 2 — Google OAuth (chưa triển khai)

- Web hiện nút **Đăng nhập với Google**; API xác thực ID token với JWKS của Google (`iss`, `aud`, `exp`, `email_verified`), không tin email hay định danh do client gửi.
- Chỉ nhận email `@gmail.com` đã được Google xác minh. Lần đầu tạo đúng một tài khoản, lưu định danh Google (`sub`) và email.
- **Quy tắc chống chiếm tài khoản:** tự động liên kết chỉ khi email Google trùng email của tài khoản đã xác minh OTP (`email_verified_at` khác NULL). Tài khoản CLI có email nhắc học trùng nhưng chưa xác minh **không** được tự liên kết; người dùng phải đăng nhập bằng tên/mật khẩu trước. Chưa có giao diện liên kết thủ công trong phạm vi này.
- Cần chủ dự án tạo Google Cloud project, OAuth consent screen, Client ID/Secret và redirect URI; đây là việc chuẩn bị, không phải mã trong issue.

## Dữ liệu

Migration `20261121000000_public_registration` thêm `email_verified_at`, `terms_accepted_at`, `pending_registrations`, `registration_throttles`. Migration `20261123090000_registration_password_after_otp` bỏ `password_hash`/`consent_at` khỏi bản chờ và thêm `verified_at`, `verification_token_hash`, `verification_expires_at` cùng CHECK bắt buộc đủ bộ ba khi đã xác minh.

- `user_accounts.username` là email đã chuẩn hoá của tài khoản tự đăng ký; tài khoản CLI giữ tên ngắn.
- Email chỉ dùng được để đăng nhập khi `email_verified_at` khác NULL; email nhắc học do CLI gán không trở thành đường đăng nhập.
- `registration_throttles` cập nhật bằng một câu SQL nguyên tử để hai yêu cầu đồng thời không cùng vượt ngưỡng.
- Hoàn tất xác minh chạy trong transaction: xoá bản chờ theo đúng băm token, kiểm tra email chưa bị gán cho tài khoản khác, tạo người dùng + tài khoản + phiên.

## Hệ quả và giới hạn

- Chưa có quên/đặt lại mật khẩu; người quên mật khẩu chỉ còn cách dùng tài khoản khác hoặc liên hệ chủ hệ thống. Cần ticket riêng trước khi mở lâu dài.
- Token xác minh chỉ giữ trong bộ nhớ màn hình đăng ký; tải lại trang giữa bước mật khẩu phải dùng **Gửi lại mã** để nhận mã mới và bắt đầu lại bước xác minh.
- Chưa có đổi email, tự xoá tài khoản, 2FA, đăng nhập Apple/Facebook/GitHub, giao diện quản trị người dùng.
- Email nhắc học do CLI gán bị coi là “đã đăng ký”; người dùng không thể tự đăng ký trùng email đó. Muốn chuyển sang tài khoản tự đăng ký cần quy trình riêng (ngoài phạm vi).
- Production phải đặt `EMAIL_PROVIDER=resend` và `RESEND_API_KEY`; nếu để `fake`, API vẫn chạy nhưng mã xác minh không được gửi thật (có cảnh báo trong log). Tên miền gửi cần SPF/DKIM đã xác minh để OTP không vào spam.
- Phát triển dùng `fake` nên không đọc được mã trong hộp thư; muốn thử tay phải dùng Resend thật hoặc kiểm thử tự động.
- Đăng nhập **chưa** khoá theo email: khoá theo email cho phép người khác khoá tài khoản của chủ sở hữu. Đây là khác biệt so với danh sách phạm vi ban đầu của issue.
- Việc báo email đã đăng ký làm lộ sự tồn tại tài khoản theo lựa chọn sản phẩm; giới hạn theo IP chỉ giảm tốc độ dò, không che thông tin.
- Chưa che chênh lệch thời gian phản hồi giữa các nhánh; mức ưu tiên thấp vì thông báo đã nêu rõ email tồn tại.
- Mở đăng ký vĩnh viễn làm tăng chi phí AI tiềm năng; vẫn dựa vào hạn mức ngày hiện có và giới hạn tần suất, cần rà ngưỡng trước khi quảng bá rộng.
- Đồng ý quyền riêng tư hiện là checkbox trong sản phẩm; chưa có trang điều khoản/chính sách đầy đủ. Chủ dự án cần bổ sung nội dung pháp lý nếu mở cho người ngoài.

## Kiểm chứng

- `apps/api/src/auth/registration.integration.test.ts`: email đã có tài khoản trả 409; bản chờ không có mật khẩu; OTP đúng trả token, chưa tạo tài khoản; token + mật khẩu + đồng ý mới tạo tài khoản và phiên; token một lần/hết hạn; mã sai/hết hạn/5 lần; gửi lại 60 giây/3 lần mỗi giờ; đăng ký lặp không phá token đã xác minh; giới hạn IP; log không lộ dữ liệu.
- `apps/api/src/auth/auth.integration.test.ts`: tài khoản CLI vẫn đăng nhập; email nhắc học không dùng để đăng nhập.
- `apps/web/src/screens/LoginScreen.test.tsx`: bốn bước, lỗi email đã đăng ký, lỗi mật khẩu/nhập lại/đồng ý, token hết hạn, focus và đếm ngược.
- `pnpm check:ui`: kịch bản Đăng ký, Nhập mã và Tạo mật khẩu ở 320/390/1280.

## Liên quan

Thay thế phần “không mở đăng ký công khai” của blueprint 4.2, mục ngoài phạm vi MVP và [ADR-003](ADR-003-private-login.md). Giữ nguyên phần phiên, cookie, CSRF, Argon2id và sở hữu dữ liệu của ADR-003. Nhắc học vẫn theo [ADR-012](ADR-012-email-reminders.md).
