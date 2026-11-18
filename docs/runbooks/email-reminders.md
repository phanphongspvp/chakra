# Runbook — Nhắc học qua email (CHAKRA-134)

Mặc định tính năng **tắt** và phát triển dùng `EMAIL_PROVIDER=fake` (không gọi mạng). Chỉ làm theo runbook này khi chủ dự án đồng ý gửi email thật. Quyết định và giới hạn ở [ADR-012](../decisions/ADR-012-email-reminders.md).

## 1. Chuẩn bị Resend và DNS

1. Tạo tài khoản Resend và thêm tên miền gửi `notify.fanfong.cloud` (hoặc tên miền con khác đã thống nhất).
2. Thêm các bản ghi DNS do Resend cung cấp trên Cloudflare: SPF, DKIM và DMARC. Chờ trạng thái xác thực trong Resend.
3. Tạo API key chỉ dùng cho gửi nhắc học.
4. Trong tệp cấu hình production trên VPS (quyền `600`), đặt:

```text
EMAIL_PROVIDER=resend
RESEND_API_KEY=<khóa thật>
REMINDER_FROM=AI Speaking Companion <noreply@notify.fanfong.cloud>
PUBLIC_API_URL=https://api.<domain>/api
APP_ORIGIN=https://app.<domain>
```

`PUBLIC_API_URL` là origin công khai của API, dùng trong link hủy. Production đứng sau Caddy, mà Caddy chỉ chuyển tiếp `/api/*` rồi bỏ tiền tố, nên phải giữ `/api`; bắt buộc HTTPS, không có query/hash/đường dẫn khác. Máy phát triển dùng `http://127.0.0.1:3000` vì gọi thẳng API. Không đặt khóa trong biến `VITE_*`.

5. Tạo lại container API để nhận biến môi trường, sau đó kiểm tra `/health`. Bộ gửi từ chối chạy với `EMAIL_PROVIDER=fake` khi `NODE_ENV=production`.

## 2. Gán email cho tài khoản

Từ thư mục repo trên VPS (hoặc máy có kết nối tới database production):

```bash
pnpm account:email learner_a learner@example.com
```

Không có luồng tự đổi/xác minh email; chủ hệ thống chịu trách nhiệm nhập đúng. Người học vẫn phải tự bật nhắc trong **Hồ sơ**.

## 3. Cron gửi

Thêm cron cho user deploy, mỗi 15 phút:

```cron
*/15 * * * * cd /opt/chakra && flock -n /tmp/chakra-reminders.lock docker compose --env-file .env -f compose.prod.yaml exec -T api node dist/reminders/send-cli.js >> /var/log/chakra-reminders.log 2>&1
```

- `flock` tránh hai lần chạy chồng nhau; `exec -T` không mở TTY.
- Log chỉ có JSON `{"due":…,"sent":…,"failed":…,"skipped":…}`. Không có email, token hay nội dung thư.
- Không thêm retry: lỗi nhà cung cấp được ghi `failed` trong `reminder_deliveries` và không gửi lại trong ngày.
- Đổi đường dẫn nếu `DEPLOY_PATH` khác `/opt/chakra`.

## 4. Kiểm tra một lần gửi thật

Chỉ làm sau khi tài khoản thử đã đồng ý nhận email.

1. Bật nhắc trong Hồ sơ và chọn giờ bằng giờ địa phương hiện tại (08:00–20:00).
2. Chạy tay một lần thay vì chờ cron:

```bash
cd /opt/chakra
docker compose --env-file .env -f compose.prod.yaml exec -T api node dist/reminders/send-cli.js
```

3. Kỳ vọng: JSON có `sent: 1`; hộp thư nhận câu chung, nút **Mở ứng dụng** và link hủy; không có bản chép lời/ghi chú.
4. Chạy lại lệnh: kỳ vọng `due: 0` và không có email thứ hai.
5. Bấm link hủy: trang GET chỉ hiện xác nhận; bấm nút mới tắt. Mở Hồ sơ thấy công tắc đã tắt.
6. Kiểm tra database (không in email/token):

```sql
SELECT status, count(*) FROM reminder_deliveries GROUP BY status;
```

## 5. Sự cố thường gặp

| Hiện tượng | Kiểm tra |
| --- | --- |
| Log báo thiếu `RESEND_API_KEY` | Biến chưa vào container; tạo lại API và kiểm tra tệp cấu hình |
| `EMAIL_PROVIDER=fake` trên production | Đặt `resend`, rồi tạo lại container |
| `due: 0` dù đã bật | Sai giờ/múi giờ, ngoài 08:00–20:59, ngày đó đã luyện, hoặc đã có bản ghi gửi |
| `failed` lặp lại | Khóa Resend, tên miền chưa xác thực hoặc lỗi mạng; không tự thử lại trong ngày |
| Email vào spam | Kiểm tra SPF/DKIM/DMARC, `REMINDER_FROM` đúng tên miền đã xác thực |
| Link hủy 404 | Token cũ đã bị thay bởi lần gửi mới, hoặc tài khoản đã tắt; dùng email mới nhất hoặc tắt trong Hồ sơ |

## 6. Tắt khẩn cấp

- Xóa hoặc chú thích dòng cron.
- Đặt `EMAIL_PROVIDER=fake` trong tệp cấu hình production và tạo lại API nếu cần chặn cả lần chạy tay.
- Không thể thu hồi email đã gửi. Tắt nhắc của từng tài khoản trong Hồ sơ hoặc bằng nút hủy trong email.

## 7. Giới hạn chưa kiểm chứng

- Chưa kiểm chứng vào inbox, DKIM/DMARC và one-click thật trên Gmail/Outlook.
- Nội dung email chỉ tiếng Việt.
- Lỗi mạng/provider có thể làm mất một lần nhắc; đổi lại không gửi trùng.
- Đi du lịch mà không mở Hồ sơ có thể nhận lệch giờ, nhưng server vẫn chặn ngoài 08:00–20:59 theo múi giờ đã lưu.
