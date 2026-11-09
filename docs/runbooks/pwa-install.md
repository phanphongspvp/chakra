# Cài PWA và kiểm tra ngoại tuyến

Hướng dẫn cho [CHAKRA-39](https://github.com/phanphongspvp/chakra/issues/39), theo blueprint 4.4. Ứng dụng cài được lên màn hình chính và mở được khung giao diện khi mạng yếu hoặc tạm mất mạng. AI, ghi âm và dữ liệu học tập **vẫn cần mạng**.

## Phần hoạt động ngoại tuyến

- Khung giao diện: HTML, JavaScript, CSS, font và biểu tượng của đúng phiên bản đã tải.
- Trang đăng nhập và thông báo ngoại tuyến.
- Không có dữ liệu hội thoại, bản chép lời, cookie hay âm thanh TTS trong cache. Service worker bỏ qua mọi request `/api` và request khác origin.

Khi ngoại tuyến, ứng dụng hiện băng thông báo chung. Trong màn Luyện tập, nút gửi và nút ghi âm bị khóa; câu trả lời không được gửi giả. Kết nối lại rồi tải lại để tiếp tục.

## Cài trên Android (Chrome)

1. Mở `https://app.fanfong.cloud` bằng Chrome. Cần HTTPS; `localhost` cũng được coi là môi trường an toàn khi phát triển.
2. Mở menu `⋮` → **Cài đặt ứng dụng** hoặc **Thêm vào Màn hình chính**.
3. Mở biểu tượng vừa tạo: ứng dụng chạy toàn màn hình, không có thanh địa chỉ.

## Cài trên iPhone/iPad (Safari)

1. Mở `https://app.fanfong.cloud` bằng Safari.
2. Bấm nút Chia sẻ → **Thêm vào Màn hình chính** → **Thêm**.
3. Mở biểu tượng để kiểm tra chế độ toàn màn hình.

iOS không có hộp thoại cài tự động như Chrome. Safari có thể xóa cache của ứng dụng ít dùng; khi đó mở lại cần mạng một lần để tải khung giao diện. Đây là giới hạn của hệ điều hành, không phải lỗi ứng dụng.

## Kiểm tra trên máy

```bash
pnpm --filter @companion/web build
pnpm --filter @companion/web preview --host 127.0.0.1 --port 4173
```

Mở `http://127.0.0.1:4173`. Service worker chỉ đăng ký ở bản production, không chạy trong `pnpm dev`.

### Kiểm tra cài đặt

1. DevTools → **Application** → **Manifest**: không có lỗi; thấy tên, `start_url`, `display: standalone`, biểu tượng 192/512 và bản maskable.
2. **Application** → **Service Workers**: trạng thái `activated`, scope `/`.
3. Chrome chỉ cho cài khi trang chạy HTTPS (hoặc localhost), manifest hợp lệ và có service worker. Chế độ ẩn danh báo lỗi `in-incognito`; dùng cửa sổ thường để cài thật.

### Kiểm tra ngoại tuyến

1. Tải trang một lần khi có mạng, chờ service worker `activated`.
2. DevTools → **Network** → chọn **Offline** (hoặc tắt Wi-Fi trên điện thoại).
3. Tải lại trang: khung giao diện vẫn mở, có băng “Bạn đang ngoại tuyến…” và trang đăng nhập báo cần mạng.
4. Mở **Application** → **Cache Storage**: chỉ có cache tên `companion-shell-<phiên bản>`; không có mục `/api`, bản chép lời, cookie hay âm thanh.
5. Trong màn Luyện tập, nút **Gửi tin nhắn** và **Ghi âm** bị khóa; không có lượt nào được coi là đã gửi.

### Kiểm tra cập nhật

1. Sửa một nội dung bất kỳ trong `apps/web` rồi chạy lại `pnpm --filter @companion/web build` khi trang đang mở.
2. Tải lại trang hoặc chuyển về tab: băng **Đã có bản mới của ứng dụng** xuất hiện. Bản mới đang chờ, chưa tự thay đổi giữa lúc luyện tập.
3. Bấm **Tải lại**: trang chuyển sang bản mới.
4. Kiểm tra **Cache Storage**: chỉ còn cache của phiên bản mới; cache `companion-shell-*` cũ đã bị xóa.

## Giới hạn

- Không đăng nhập, tạo buổi, gửi lượt, nhận xét, phát TTS hoặc xem lịch sử khi ngoại tuyến.
- Không có push notification, đồng bộ nền, AI ngoại tuyến hay phát hành app store.
- Chất lượng cache phụ thuộc trình duyệt; tắt dữ liệu trang hoặc gỡ ứng dụng sẽ xóa bản ngoại tuyến.
- Không cache phản hồi API để tránh lộ dữ liệu giữa các lần đăng nhập hoặc giữa người dùng.

## Môi trường đã kiểm chứng

- Chromium chạy qua Playwright, viewport 412×915 (mô phỏng điện thoại), ngày 2026-11-09.
- Manifest không lỗi; `Page.getInstallabilityErrors` chỉ báo `in-incognito` vì trình duyệt kiểm thử chạy ẩn danh.
- Ngoại tuyến: khung ứng dụng tải từ cache, băng thông báo và thông báo đăng nhập hiện đúng; `fetch('/api/health')` lỗi mạng; cache không có mục `/api`.
- Cập nhật: bản mới ở trạng thái `installed`/chờ, băng cập nhật hiện; sau khi bấm **Tải lại**, chỉ còn cache của phiên bản mới.
- Chưa kiểm tra trên điện thoại thật trong phiên này; người dùng cần cài và thử ngoại tuyến trên Android/iOS trước khi coi AC-01/AC-02 là đạt đầy đủ.
