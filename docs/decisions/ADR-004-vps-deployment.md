# ADR-004 — Triển khai bộ khung lên VPS

**Trạng thái:** Đề xuất triển khai cho CHAKRA-12, chờ review. Không đổi trạng thái các ADR trước; bám mô hình triển khai đã duyệt trong kiến trúc (một VPS, Docker Compose, Caddy, ảnh build ở CI).

**Cập nhật CHAKRA-25:** phần triển khai thủ công qua SSH, nhánh production là `main`, việc publish ảnh khi gộp vào `main` và việc build/pull ảnh production qua GHCR được thay bằng mô hình nhánh `release-prd`, build Docker ngay trên VPS và triển khai tự động trong [ADR-008](ADR-008-automatic-production-deploy.md). File compose production chuyển từ `infra/compose.prod.yaml` sang `compose.prod.yaml` ở gốc repo. Các quyết định còn lại của ADR này vẫn giữ nguyên.

**Cập nhật CHAKRA-55:** tên miền production đi qua Cloudflare proxy. Caddy và API phải tin dải IP Cloudflare để `TRUST_PROXY` vẫn tính giới hạn đăng nhập theo IP người dùng, và hostname SSH phải là bản ghi DNS only thay vì hostname đang được proxy. Chi tiết ở [ADR-009](ADR-009-cloudflare-proxy.md). Câu "Caddy ghi đè `X-Forwarded-For` bằng IP kết nối thật" ở dưới chỉ còn đúng khi không có proxy bên ngoài hoặc khi dải IP của proxy đó nằm trong `trusted_proxies`.

## Phương án

- **Ảnh container:** hai ảnh, `chakra-api` (Node 24.7.0, chỉ phụ thuộc production, chạy bằng user `node`) và `chakra-web` (Caddy phục vụ web tĩnh đã build, kèm `Caddyfile`). GitHub Actions build khi gộp vào `main` và đẩy lên GHCR với thẻ cố định `sha-<commit>`; không dùng thẻ `latest` để quay lại bản cũ được rõ ràng. VPS RAM 2 GB chỉ `pull`. **(Đã thay thế bởi CHAKRA-25: VPS build ảnh tại chỗ, không dùng GHCR.)**
- **Mạng:** chỉ Caddy mở cổng 80/443. API và PostgreSQL không có cổng công bố ra máy chủ. Caddy tự lấy/gia hạn chứng chỉ cho `DOMAIN` và chuyển HTTP sang HTTPS. `APP_ORIGIN` được Compose đặt là `https://${DOMAIN}` nên đúng quy tắc cookie `Secure` + `__Host-` của [ADR-003](ADR-003-private-login.md); không hạ cấu hình để chạy bằng HTTP/IP.
- **IP client và giới hạn đăng nhập:** Caddy ghi đè `X-Forwarded-For` bằng IP kết nối thật. Mạng Docker có subnet cố định `172.29.0.0/24`; API được đặt `TRUST_PROXY` đúng subnet đó nên giới hạn 5 lần/phút của ADR-003 tính theo IP client thay vì IP của Caddy. Mặc định (không đặt biến) vẫn không tin header.
- **Migration:** dịch vụ `migrate` một lần chạy trước API (`depends_on: service_completed_successfully`). Migration chỉ đi tiến; quay lại ảnh cũ không hoàn tác migration, nên cần giữ migration tương thích ngược một lần phát hành.
- **Triển khai:** thủ công qua SSH bằng `infra/scripts/deploy.sh <thẻ>`; cùng lệnh dùng để quay lại thẻ trước. Bí mật chỉ nằm trong `/opt/chakra/.env` trên VPS (`chmod 600`), không trong Git, ảnh hay log. **(Đã thay thế bởi ADR-008: tự động qua GitHub Actions.)**
- **Giám sát:** UptimeRobot (gói miễn phí) kiểm tra `GET /api/health` từ bên ngoài; cron `monitor.sh` trên VPS báo Telegram khi ổ đĩa ≥ 85% hoặc container không chạy/không khỏe. `/health` không kiểm tra database (giữ nguyên hợp đồng hiện có); trạng thái PostgreSQL được kiểm bằng healthcheck container. Log container xoay vòng 3 × 10 MB.

## Không làm trong issue này

Sao lưu/khôi phục (CHAKRA-13), tự động triển khai không qua người (đã thay đổi ở CHAKRA-25), Kubernetes, hàng đợi, nhiều máy chủ. Một VPS là điểm lỗi duy nhất. Cho tới khi CHAKRA-13 xong chỉ dùng dữ liệu giả.

## Kiểm chứng

Local: build hai ảnh, chạy Compose với `DOMAIN=localhost` (chứng chỉ nội bộ của Caddy) và kiểm tra chuyển hướng HTTP→HTTPS, cookie, đăng nhập, cổng công bố, và giới hạn đăng nhập theo IP client. Kiểm thử tích hợp có thêm trường hợp `trustProxy`. Kiểm chứng trên VPS thật, chứng chỉ Let's Encrypt, điện thoại thật và cảnh báo Telegram/UptimeRobot thực hiện tại VPS và được ghi ở issue.
