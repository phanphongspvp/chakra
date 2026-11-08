# Chuyển web sang Cloudflare Pages (Giai đoạn 3b/3c)

Hướng dẫn cho [CHAKRA-59](https://github.com/phanphongspvp/chakra/issues/59) theo [ADR-009](../decisions/ADR-009-cloudflare-supabase-prisma.md). **3a–3c đã hoàn tất ngày 07/11/2026:** web ở Cloudflare Pages (`app.fanfong.cloud`), API ở `api.fanfong.cloud`, Caddy chỉ reverse proxy API. Tài liệu giữ lại để kiểm tra, rollback hoặc làm lại khi cần.

## Điều kiện

- Project Pages (Direct Upload), production branch `release-prd` (ví dụ `chakra-web`).
- GitHub secrets: `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN` (quyền Pages: Edit).
- GitHub variables:
  - `CLOUDFLARE_PAGES_PROJECT=chakra-web`
  - `WEB_API_BASE_URL=https://api.fanfong.cloud/api`
  - `ENABLE_PAGES_DEPLOY=true` (bật job deploy web).
- API đã trả `https://api.fanfong.cloud/api/health` = 200 và CORS cho `https://app.fanfong.cloud`.

## 1. Deploy thử lên Pages

1. Merge PR và tạo release `main` → `release-prd`.
2. Workflow chạy `deploy` (API) xong mới chạy `deploy-web`.
3. Mở `https://<project>.pages.dev`:
   - Trang và asset tải được; deep link (ví dụ `/sessions`) trả `index.html`, không 404.
   - `curl -sI` thấy `strict-transport-security`, `x-content-type-options`, CSP report-only; asset `/assets/*` có cache `immutable`.
   - Đăng nhập sẽ **không** hoạt động vì CORS chỉ cho `https://app.fanfong.cloud`; chỉ kiểm tra tải trang/asset ở bước này.

## 2. Gắn custom domain và chuyển DNS

1. Pages project → **Custom domains** → `app.fanfong.cloud` → Set up.
2. Cloudflare sẽ tạo bản ghi; bản ghi A hiện tại của `app` (trỏ VPS, proxied) sẽ bị thay.
3. Làm trong cửa sổ ngắn; bản ghi `api` và `deploy` (DNS only) không đổi.

## 3. Kiểm tra

```bash
curl -sS -o /dev/null -w 'web=%{http_code} %{content_type}\n' https://app.fanfong.cloud/
curl -sS -o /dev/null -w 'api=%{http_code} %{content_type}\n' https://api.fanfong.cloud/api/health
```

- Mong đợi `web=200 text/html` và `api=200 application/json`. Deep link (ví dụ `/sessions`) trả `index.html` nhờ SPA fallback mặc định của Pages, không cần `_redirects`.
- `app.fanfong.cloud/api/*` **không** còn đi tới Caddy/API: Pages trả `index.html` với 200, nên `curl -f` vào đó sẽ "đạt" mà không kiểm tra được API.
- Đăng nhập, tạo buổi, lịch sử, ghi âm, phát giọng nói trên điện thoại thật.
- Kiểm tra header bảo mật (`strict-transport-security`, CSP report-only) và cache asset.

## 4. Quay lại

1. Trong Cloudflare DNS, trả `app.fanfong.cloud` về bản ghi A trỏ VPS (proxied) như trước.
2. Sau 3c, Caddy chỉ còn site API. Rollback vẫn dùng được ảnh trước 3c vì `compose.prod.yaml` truyền `DOMAIN` cho container Caddy (Caddyfile cũ cần biến này) và `deploy.sh` tự gắn thêm tên `chakra-caddy` cho ảnh cũ còn mang tên `chakra-web`. Chọn tag trước 3c rồi rollback:

   ```bash
   cd /opt/chakra
   docker images 'chakra-api:sha-*' | head    # chọn tag trước 3c
   ./infra/scripts/deploy.sh --rollback sha-<tag-trước-3c>
   ```

   Ảnh trước 3c có site web và chứa sẵn web tĩnh. Cách khác: checkout commit trước 3c rồi deploy lại theo runbook cũ; chỉ thêm site web vào `infra/Caddyfile` hiện tại là không đủ vì `infra/Dockerfile.caddy` (trước là `Dockerfile.web`) không còn build web.
3. Giữ deployment Pages cũ để chọn lại nếu cần; có thể bỏ custom domain trong Pages.

## 5. Dọn dẹp (3c)

Đã áp dụng:

- `infra/Caddyfile`: chỉ còn site API (`api.domain`), bỏ site web.
- `infra/Dockerfile.caddy` (trước là `Dockerfile.web`): không build web/copy `dist`; image `chakra-caddy` chỉ còn Caddyfile.
- `deploy.sh`: health check dùng `API_DOMAIN` (gọi vòng qua Caddy, chứng chỉ Origin CA nên dùng `-k` cho kiểm tra nội bộ); kiểm tra chứng chỉ Origin CA tại tệp trước khi deploy; giữ đường rollback qua mốc 3c.
- `compose.prod.yaml`: `caddy` nhận `API_DOMAIN` và `DOMAIN` (biến thứ hai chỉ để ảnh trước 3c còn chạy được); các service còn lại giữ nguyên để rollback.

Lưu ý: không xóa database/volume PostgreSQL cũ ngay; giữ ít nhất một tuần và diễn tập rollback trước khi bỏ.

## Cache, WAF và header

- Pages: `apps/web/public/_headers` đặt HSTS, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, CSP report-only và cache cho `/assets/*`. HTML dùng mặc định của Pages (`max-age=0, must-revalidate`), không khai báo riêng.
- CSP report-only chưa có endpoint nhận báo cáo: xem vi phạm trong console trình duyệt (trên điện thoại cần remote debugging), thêm `report-to` khi có nơi thu thập.
- API: Cache Rule bypass cho `api.fanfong.cloud`; kiểm tra `cf-cache-status: DYNAMIC`. API vẫn trả `no-store`.
- Cloudflare WAF (gói Free): bật ruleset managed mặc định của gói Free; bản Cloudflare Managed Ruleset đầy đủ cần gói Pro.
- Rate limiting (gói Free): host `api.fanfong.cloud`, path `/api/auth/login`, 6 request/10 giây/IP, chặn 10 giây. Gói Free chỉ cho chu kỳ/thời gian này nên rule chỉ làm chậm brute force; lớp chính vẫn là giới hạn 5 lần/phút trong API.
- Upload: Cloudflare và Caddy không chặn; API từ chối body quá lớn (khoảng >5 MB) với “Dữ liệu gửi lên quá lớn”. Bản ghi hợp lệ 1–120 giây nằm trong giới hạn.
- Monitor: dùng GET `https://api.fanfong.cloud/api/health`. HEAD trả 401 do hook xác thực; không dùng HEAD để kiểm tra.
- Cookie phiên vẫn là `__Host-`, `Secure`, `SameSite=Strict`; `app` và `api` cùng site nên vẫn gửi được.

## IP người dùng

- Trước 3c, Caddy ghi `X-Forwarded-For` bằng IP kết nối trực tiếp. Khi Cloudflare đứng trước, IP đó là IP edge, nên `infra/Caddyfile` được cấu hình thêm:
  - `trusted_proxies static` với dải IP Cloudflare (làm mới từ <https://www.cloudflare.com/ips-v4> và <https://www.cloudflare.com/ips-v6>);
  - `trusted_proxies_strict` và `client_ip_headers cf-connecting-ip`;
  - `reverse_proxy ... { header_up X-Forwarded-For {client_ip} }`.
- API vẫn chỉ tin `TRUST_PROXY=172.29.0.0/24` (mạng Docker của Caddy). Nhờ vậy giới hạn đăng nhập 5 lần/phút tính theo từng người dùng, và header giả từ client bị bỏ.
- `deploy.sh` chạy `caddy validate` trên image vừa build trước khi thay container; Caddyfile sai sẽ dừng deploy.
- Kiểm tra nhanh sau deploy: đăng nhập đúng vẫn được; gửi 6 lần sai liên tiếp từ một IP thì lần thứ 6 trả `429 Too Many Requests`.
