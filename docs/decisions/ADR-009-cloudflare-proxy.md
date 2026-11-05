# ADR-009 — Cloudflare đứng trước Caddy cho tên miền production

**Trạng thái:** Đề xuất cho CHAKRA-55, ngày 05/11/2026. Người dùng cho biết đã chuyển nameserver của `fanfong.cloud` từ Mat Bao sang Cloudflare và bật proxy cho `app.fanfong.cloud`. ADR này ghi nhận thay đổi đó và cách giữ đúng IP người dùng. Mô hình một VPS, Docker Compose và Caddy của [ADR-004](ADR-004-vps-deployment.md)/[ADR-008](ADR-008-automatic-production-deploy.md) vẫn giữ nguyên.

## Bối cảnh

Trước ngày 03/11/2026, tên miền production dùng DNS của Mat Bao và người dùng kết nối trực tiếp tới Caddy trên VPS. Sau khi chuyển sang Cloudflare và bật proxy (đám mây cam):

- `app.fanfong.cloud` phân giải ra IP của Cloudflare edge, kèm bản ghi `AAAA`.
- Cloudflare chỉ chuyển tiếp HTTP/HTTPS (80/443), không chuyển tiếp SSH (22).
- Caddy thấy IP của edge Cloudflare là "client", nên `X-Forwarded-For` chuyển tới API chứa IP edge thay vì IP người dùng.

Hệ quả đã quan sát:

1. Workflow `Deploy production` (run 41690847343) lỗi `ssh: connect to host *** port 22: Network is unreachable` và không chạy được lệnh nào trên VPS; production vẫn chạy ảnh cũ.
2. Giới hạn 5 lần đăng nhập mỗi phút của [ADR-003](ADR-003-private-login.md) tính theo IP edge, nên người dùng khác nhau đi qua cùng một edge dùng chung hạn mức và có thể bị `429` oan.

## Quyết định

1. **Giữ Cloudflare cho lưu lượng web.** `app.fanfong.cloud` tiếp tục đi qua proxy Cloudflare. Cloudflare chấm dứt TLS phía người dùng; Caddy vẫn giữ chứng chỉ Let's Encrypt cho kết nối Cloudflare → VPS. Khuyến nghị chế độ SSL **Full (strict)** để Cloudflare xác thực chứng chỉ gốc.
2. **Tách hostname SSH khỏi hostname web.** Tạo bản ghi `A` **DNS only** (đám mây xám) cho host SSH, ví dụ `ssh.<tên-miền>`, trỏ về IP thật của VPS. `DEPLOY_HOST` dùng hostname này và `DEPLOY_KNOWN_HOSTS` được tạo lại theo hostname mới. Không dùng hostname đang được proxy cho SSH.
3. **Caddy chỉ tin edge Cloudflare.** `infra/Caddyfile` khai báo `servers { trusted_proxies static <dải IPv4/IPv6 Cloudflare> }`. Khi peer là Cloudflare, Caddy đọc `X-Forwarded-For` do Cloudflare gửi và nối thêm IP edge; khi peer không tin cậy (kết nối thẳng tới IP VPS), Caddy bỏ header do client gửi và thay bằng IP peer thật.
4. **API tin mạng Docker của Caddy và dải IP Cloudflare.** `compose.prod.yaml` đặt `TRUST_PROXY` gồm `172.29.0.0/24` và dải IPv4/IPv6 Cloudflare. Fastify dùng `@fastify/proxy-addr`: đi từ phải sang trái, bỏ qua địa chỉ thuộc dải tin cậy, lấy địa chỉ không tin cậy đầu tiên làm `request.ip`.
5. **Giới hạn tường lửa.** 80/443 chỉ nhận dải IP Cloudflare; 22 chỉ nhận dải IP GitHub Actions nếu cấu hình được. ADR-008 đã ghi việc chưa giới hạn `from=` cho khóa SSH; việc này vẫn là cải tiến sau.

## Hệ quả

- **Tích cực:** thêm CDN, TLS và giảm bề mặt DDoS; IP người dùng vẫn đúng cho giới hạn đăng nhập; không phải mở thêm cổng.
- **Đánh đổi:** Cloudflare là điểm lỗi và điểm tin cậy mới; dải IP Cloudflare có thể thay đổi nên phải đồng bộ ở hai tệp; gia hạn chứng chỉ Let's Encrypt có thể bị WAF/bot protection chặn nếu không cho phép đường ACME.
- **Giới hạn nhỏ:** người dùng Cloudflare WARP có IP nằm trong dải Cloudflare. Chuỗi `X-Forwarded-For` vẫn cho ra IP đó nên hạn mức vẫn tính theo từng người; nếu toàn bộ chuỗi đều thuộc dải tin cậy thì `request.ip` rơi về địa chỉ xa nhất trong chuỗi. Ghi nhận để theo dõi, không chặn phát hành.

## Phương án đã cân nhắc

- **Chỉ dùng `client_ip_headers`:** Caddy 2.11.7 có tùy chọn này ở cấp `servers`, nhưng khi chuyển tiếp Caddy vẫn nối IP peer vào `X-Forwarded-For`; API vẫn phải tin dải Cloudflare. Không đủ một mình.
- **Đặt `TRUST_PROXY=true`:** tin mọi header, cho phép giả IP để né giới hạn đăng nhập. Không dùng.
- **Cloudflare Tunnel thay vì mở 80/443:** thay đổi lớn, ngoài phạm vi issue này.
- **Tắt proxy Cloudflare cho tên miền web (DNS only):** mất CDN/TLS của Cloudflare; người dùng đã chọn dùng proxy nên không làm.

## Kiểm chứng

- `caddy validate` với image `caddy:2.11.7-alpine` và `DOMAIN=example.com`: `Valid configuration`.
- Chạy Caddy 2.11.7 thật trong Docker với `trusted_proxies static` rồi đo header Caddy chuyển tới upstream (`reverse_proxy`):
  - Peer **không** thuộc dải tin cậy (client đi thẳng): Caddy bỏ `X-Forwarded-For` do client gửi và thay bằng IP peer thật. Ví dụ gửi `1.2.3.4` giả, upstream nhận `127.0.0.1`.
  - Peer **thuộc** dải tin cậy (Cloudflare edge): Caddy giữ `X-Forwarded-For` do Cloudflare gửi và nối thêm IP edge. Ví dụ `203.0.113.7` → `203.0.113.7, 127.0.0.1`.
- Kiểm thử `@fastify/proxy-addr` với đúng giá trị `TRUST_PROXY` lấy từ `compose.prod.yaml` (23 mục gồm mạng Docker), peer là IP container Caddy: 5 chuỗi `X-Forwarded-For` thực tế đều cho IP người dùng đúng — qua Cloudflare (`203.0.113.7`), qua Cloudflare IPv6 (`2001:db8::7`), đi thẳng không Cloudflare (`198.51.100.5`), và cả trường hợp xấu nhất có tiền tố giả (`1.2.3.4, 203.0.113.7, 162.158.10.20` → `203.0.113.7`).
- Đồng bộ dải IP: 22 dải Cloudflare trong `infra/Caddyfile` khớp đúng 22 dải trong `TRUST_PROXY` của `compose.prod.yaml`.
- Bốn lệnh gốc `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`: đạt.
- Chưa kiểm chứng trên production thật; cần người dùng tạo bản ghi SSH DNS only, cập nhật `DEPLOY_HOST`/`DEPLOY_KNOWN_HOSTS` rồi chạy lại deploy.

## Việc cần làm sau

- Đồng bộ dải IP khi Cloudflare công bố thay đổi (nguồn: https://www.cloudflare.com/ips/).
- Theo dõi gia hạn chứng chỉ Let's Encrypt sau khi bật proxy; nếu lỗi, cho phép đường `/.well-known/acme-challenge` hoặc chuyển sang DNS-01 với plugin Cloudflare.
- Giới hạn `from=` cho khóa SSH và tường lửa 80/443 theo dải Cloudflare.
