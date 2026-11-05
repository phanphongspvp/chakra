# ADR-010 — nginx nội bộ và Cloudflare Tunnel thay Caddy cho production

**Trạng thái:** Đề xuất cho CHAKRA-57, ngày 05/11/2026. Thay thế hướng "Caddy tin dải IP Cloudflare" của ADR-009 (đang đề xuất ở PR #56); giữ nguyên phần tách hostname SSH khỏi hostname web. Không thay đổi mô hình một VPS, Docker Compose và build ảnh tại chỗ của [ADR-004](ADR-004-vps-deployment.md)/[ADR-008](ADR-008-automatic-production-deploy.md).

## Bối cảnh

Caddy là entry công khai của production: nhận cổng 80/443, tự cấp và gia hạn chứng chỉ Let's Encrypt, phục vụ file tĩnh của PWA và chuyển tiếp `/api/*` tới API Fastify. Sau khi tên miền đi qua Cloudflare proxy (ADR-009), Cloudflare chấm dứt TLS phía người dùng rồi chuyển tiếp HTTP/HTTPS tới Caddy; Caddy vẫn phải giữ chứng chỉ cho đoạn Cloudflare → VPS.

Người dùng muốn gỡ Caddy khỏi VPS và dùng Cloudflare Tunnel:

- VPS chỉ mở kết nối **ra ngoài** tới Cloudflare; không mở cổng 80/443 vào Internet.
- Không cần chứng chỉ Let's Encrypt/ACME trên VPS, hết rủi ro gia hạn và rủi ro WAF chặn ACME.
- Giảm bề mặt tấn công: không còn cổng công khai cho web.

`cloudflared` là proxy, **không phục vụ file tĩnh** và **không cắt tiền tố đường dẫn**. Trình duyệt gọi `/api/...`, còn API đăng ký route ở gốc (`/health`, `/auth/me`, ...). Vì vậy vẫn cần một web server nội bộ làm hai việc: phục vụ `apps/web/dist` và chuyển `/api/` tới `api:3000` sau khi bỏ tiền tố.

## Quyết định

1. **Thay Caddy bằng nginx trong ảnh web.** `infra/Dockerfile.web` dùng `nginx:1.30.6-alpine` thay `caddy:2.11.7-alpine`; `infra/nginx.conf` phục vụ `/usr/share/nginx/html`, đặt `location /api/` chuyển tới `http://api:3000/` (dấu `/` cuối để cắt tiền tố), và fallback SPA `try_files $uri $uri/ /index.html`.
2. **Không publish cổng web ra Internet.** `compose.prod.yaml` đổi service `caddy` thành `web`, bỏ `80:80`/`443:443`; chỉ publish loopback `127.0.0.1:8080:80` để script deploy kiểm tra health trên VPS. Bỏ volume `caddy-data` khỏi Compose; volume cũ trên đĩa được giữ và dọn tay sau khi ổn định.
3. **Thêm `cloudflared` vào Compose.** Image `cloudflare/cloudflared:2026.10.7`, chạy `tunnel --no-autoupdate run` với `TUNNEL_TOKEN` lấy từ `.env`. Container nằm trong mạng Docker nội bộ, không publish cổng. Tunnel và public hostname được tạo trên Cloudflare Zero Trust; hostname `app.fanfong.cloud` trỏ `http://web:80`, DNS là CNAME tới tunnel (đang proxy).
4. **Client IP đi qua `CF-Connecting-IP`.** nginx đặt `X-Forwarded-For` bằng `CF-Connecting-IP` do Cloudflare edge gắn; nếu header vắng (ví dụ health check qua loopback), fallback `$remote_addr`. API chỉ tin mạng Docker `172.29.0.0/24` qua `TRUST_PROXY`; bỏ 22 dải IP Cloudflare khỏi `infra/Caddyfile`/`compose.prod.yaml` vì không còn Caddy đứng trước.
5. **Cập nhật script vận hành.** `deploy.sh` build `api web`, kiểm tra `web`/`cloudflared` ở trạng thái chạy, health check qua `http://<DOMAIN>:8080/api/health` với `--resolve <DOMAIN>:8080:127.0.0.1`. `monitor.sh` theo dõi `postgres api web cloudflared`.
6. **TLS do Cloudflare đảm nhận.** Không cấp chứng chỉ trên VPS. Đặt SSL/TLS ở chế độ **Full** (không dùng Full strict vì không còn chứng chỉ gốc để xác thực).
7. **Tường lửa chỉ mở 22.** Tunnel dùng kết nối ra ngoài (QUIC 7844, fallback 443). Bỏ rule cho 80/443. SSH vẫn cần bản ghi `A` **DNS only** hoặc IP thật của VPS cho `DEPLOY_HOST`; tunnel không mở cổng 22.

## Phương án đã cân nhắc

- **Giữ Caddy nhưng chỉ nội bộ, cloudflared trỏ `caddy:80`:** ít thay đổi nhất và giữ nguyên hành vi `handle_path /api/*`, nhưng vẫn còn Caddy và image lớn; người dùng muốn gỡ hẳn.
- **Cloudflare Pages cho web + tunnel cho API:** tách web khỏi VPS nhưng phải đổi API base URL/CORS và thêm pipeline thứ hai; lớn hơn phạm vi issue này.
- **Fastify phục vụ luôn web tĩnh:** gộp web vào API, giảm một container nhưng gắn web với API và khó tách sau.
- **nginx `$proxy_add_x_forwarded_for`:** phụ thuộc việc Cloudflare/cloudflared chuyển tiếp `X-Forwarded-For`; chọn `CF-Connecting-IP` để lấy IP người dùng chắc chắn hơn.
- **Mở cổng 80/443 dự phòng:** loại vì làm mất mục tiêu không phơi VPS ra Internet.

## Hệ quả và rủi ro

- **Đổi DNS là thao tác một lần.** Bản ghi `A` đang proxy cho `app.fanfong.cloud` phải đổi thành CNAME tới tunnel. Nếu deploy tunnel đầu tiên thất bại, script áp lại compose cũ (Caddy) và bật lại dịch vụ, nhưng không kiểm tra được health vì compose cũ không có service `web`; script báo cần can thiệp tay. Phải đổi DNS về bản ghi `A` thủ công để web hoạt động lại. Các lần rollback sau (tunnel → tunnel) không gặp vấn đề này.
- **Không còn đường dự phòng công khai.** Khi `cloudflared` dừng hoặc Cloudflare Tunnel lỗi, web không truy cập được; không còn Caddy trên 80/443 để nhận lưu lượng trực tiếp.
- **Token tunnel là bí mật.** Chỉ đặt trong `.env` trên VPS (quyền 600), không commit, không ghi log. Người có quyền Docker trên VPS tương đương root nên vẫn đọc được token; đây là đánh đổi đã chấp nhận cho MVP.
- **Phụ thuộc header `CF-Connecting-IP`.** Cần kiểm chứng trên tunnel thật rằng header được Cloudflare gắn và cloudflared chuyển tiếp. Nếu thiếu, `request.ip` sẽ là IP container cloudflared và giới hạn đăng nhập bị gộp chung.
- **Health check qua loopback 8080.** Nếu cổng 8080 trên VPS đang bận, đổi cổng publish và cập nhật `deploy.sh`/`README`.
- **nginx chạy mặc định trong container.** Chấp nhận cho MVP; có thể chuyển sang image unprivileged ở issue sau.
- **Volume `chakra_caddy-data` cũ** không còn dùng nhưng không bị xóa tự động; dọn tay sau khi tunnel ổn định.
- **Giới hạn upload:** `client_max_body_size 6m` để chứa file âm thanh tối đa 5 MB của API.

## Kiểm chứng

- `docker compose -f compose.prod.yaml config` với `DOMAIN`, `POSTGRES_PASSWORD`, `GEMINI_API_KEY`, `IMAGE_TAG`, `CLOUDFLARE_TUNNEL_TOKEN` giả: hợp lệ.
- `nginx -t` trong image `nginx:1.30.6-alpine` với `infra/nginx.conf`: hợp lệ.
- `bash infra/scripts/deploy.test.sh`: đạt, gồm build `api web`, container `web`/`cloudflared`, health check loopback và rollback.
- `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`: đạt.
- Chưa kiểm chứng trên production thật: cần tạo tunnel, đổi DNS, cập nhật `.env`/secret SSH và deploy. Ghi kết quả vào issue #57.
