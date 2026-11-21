# ADR-012 — Nhắc học qua email

**Trạng thái:** Chủ dự án chốt ngày 18/11/2026 trong [CHAKRA-134](https://github.com/phanphongspvp/chakra/issues/134#issuecomment-6973426479): chọn email qua Resend, mỗi ngày tối đa một lần và chỉ khi ngày đó chưa luyện. Đã triển khai trong một PR; chờ review.

## Bối cảnh

- Blueprint 3.4 yêu cầu nhắc học nhẹ nhàng: mặc định tắt, chỉ bật khi đồng ý, tùy chỉnh được, không gửi dồn dập; làm sau MVP.
- Trước issue này chưa có thông báo, email hay push. Service worker chỉ cache khung giao diện, không có `push`. Telegram chỉ dùng cho cảnh báo vận hành qua `infra/scripts/monitor.sh`.
- Tài khoản do chủ hệ thống cấp, không có đăng ký công khai và chưa lưu email hay múi giờ.
- CHAKRA-121 đã có thẻ **Quay lại nhẹ nhàng** sau ít nhất 3 ngày nghỉ; nhắc học phải tránh gửi dồn dập và không dùng dữ liệu học tập trong nội dung.

## Quyết định

1. **Kênh:** email qua [Resend](https://resend.com). Email hoạt động trên mọi thiết bị, kể cả iPhone không cài PWA; Web Push trên iOS chỉ có từ 16.4 và bắt buộc cài vào Màn hình chính. VPS đã có cron nên không cần hạ tầng mới.
2. **Đồng ý và mặc định:** `users.reminder_enabled` mặc định `false`. Chỉ bật khi người dùng tự bấm trong Hồ sơ và tài khoản đã có email; lưu `reminder_consent_at` và xóa khi tắt/hủy. Không gửi khi thiếu email, múi giờ hoặc giờ nhận.
3. **Giới hạn:** tối đa một email trong một ngày địa phương, khóa bằng `reminder_deliveries` UNIQUE `(user_id, local_date)`. Không gửi nếu ngày đó đã có buổi luyện có ít nhất một lượt (`conversations.created_at` hoặc `ended_at` quy đổi theo múi giờ người dùng); buổi mới chưa có lượt không tính, cùng quy ước `GET /progress`. Chỉ gửi trong khung 08:00–20:59 giờ địa phương; giờ yên tĩnh là 21:00–08:00. Không gửi bù khi lỡ giờ. `conversation_turns` không có cột thời gian nên buổi bắt đầu hôm trước và tiếp tục hôm nay có thể không được tính.
4. **Dữ liệu:** `user_accounts.email` (unique, chữ thường) do chủ hệ thống gán bằng `pnpm account:email`; không dùng để đăng nhập/khôi phục. `users` thêm `reminder_hour` (CHECK 8–20), `reminder_timezone` (IANA), `reminder_consent_at`, `reminder_unsubscribe_hash`. Bảng `reminder_deliveries` chỉ giữ trạng thái gửi, không giữ email, token hay nội dung.
5. **API:** `GET/PATCH /reminders` tách khỏi `/preferences` để không đổi hợp đồng CHAKRA-131. PATCH nhận `{ enabled, hour?, timezone? }`; bật khi thiếu email trả `409 email_missing`; giờ/múi giờ sai trả 400; sai origin/content-type trả 403. Link hủy dùng token 32 byte ngẫu nhiên, chỉ lưu SHA-256: `GET /reminders/unsubscribe?token=…` hiện trang xác nhận, `POST` mới tắt; POST không cần phiên và chấp nhận one-click của email client.
6. **Gửi:** module `apps/api/src/reminders/`; provider Resend nằm sau giao diện `ReminderEmailProvider`, mặc định `EMAIL_PROVIDER=fake` khi phát triển và từ chối chạy fake trên production. Cron VPS mỗi 15 phút chạy `dist/reminders/send-cli.js` với `flock`. Link hủy dùng `PUBLIC_API_URL`; production phải là `https://api.<domain>/api` vì Caddy chỉ chuyển tiếp `/api/*` rồi bỏ tiền tố, còn máy phát triển gọi thẳng `http://127.0.0.1:3000`.
7. **At-most-once:** chèn `reminder_deliveries` trạng thái `sending` trước khi gọi provider; UNIQUE chặn gửi trùng. Lỗi/timeout ghi `failed` và **không tự thử lại**; tiến trình chết giữa chừng không gửi lại. Đổi lại, một lần nhắc có thể bị mất.
8. **Nội dung:** câu chung + nút mở `/practice` + link hủy; không có bản chép lời, ghi chú, chủ đề, số buổi hay tiến bộ. Có `List-Unsubscribe` và `List-Unsubscribe-Post`, bản text, không pixel theo dõi, không đính kèm. Log chỉ đếm `due/sent/failed/skipped`.
9. **Tài liệu:** cập nhật `ARCHITECTURE.md`, `README.md`, mục Quyền riêng tư trong Hồ sơ và runbook email. Không thêm issue con; triển khai trong một PR theo yêu cầu chủ dự án.

## Phương án đã loại

- **Web Push:** không phí và hợp PWA, nhưng iOS cần 16.4+ và cài màn hình chính, phải thêm `push`/`notificationclick` và vòng đời subscription theo thiết bị.
- **Telegram:** không phí gửi nhưng phải liên kết `chat_id`; blueprint xếp nhắc học Telegram theo lịch ngoài MVP.
- **Chỉ nhắc trong ứng dụng:** đơn giản nhất nhưng không với tới người không mở app, gần trùng thẻ quay lại CHAKRA-121.
- **Lưu token hủy dạng thô:** đơn giản hơn nhưng lộ token nếu đọc được database; token chỉ dùng một mục đích nên chọn lưu hash.

## Hệ quả

- Thêm một migration, một module API, hai route, một mục Hồ sơ và kịch bản `check:ui`; không thêm Redis, hàng đợi hay dịch vụ mới.
- Production cần tài khoản Resend, xác thực tên miền con `notify.fanfong.cloud` (SPF/DKIM/DMARC), `RESEND_API_KEY` trong tệp cấu hình production và cron. Chưa cấu hình thì chưa gửi thật.
- Email là PII mới: không log, không dùng cho đăng nhập, không đưa vào dữ liệu kiểm thử; xóa khi chủ hệ thống xóa tài khoản.
- Chưa kiểm chứng khả năng vào inbox, DKIM/DMARC và one-click thật trên Gmail/Outlook.
- Nội dung email hiện chỉ tiếng Việt vì ngôn ngữ giao diện lưu ở `localStorage`, không có trên server.
