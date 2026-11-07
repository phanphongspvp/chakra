# Chuyển web sang Cloudflare Pages (Giai đoạn 3b/3c)

Hướng dẫn cho [CHAKRA-59](https://github.com/phanphongspvp/chakra/issues/59) theo [ADR-009](../decisions/ADR-009-cloudflare-supabase-prisma.md). API đã ở `api.fanfong.cloud` (3a); web hiện vẫn do Caddy phục vụ.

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
2. Caddy vẫn còn site web (chưa bỏ ở 3b), nên web cũ hoạt động lại ngay.
3. Giữ deployment Pages cũ để chọn lại nếu cần.

## 5. Dọn dẹp (3c)

Sau khi ổn định:

- `infra/Caddyfile`: bỏ site web, chỉ giữ `api.domain`.
- `infra/Dockerfile.web`: bỏ bước build web và copy `dist`; image chỉ còn Caddyfile.
- `deploy.sh`: health check chuyển từ `DOMAIN` sang `API_DOMAIN` (vì `app` không còn trỏ VPS).
- `compose.prod.yaml`: giữ `caddy` + `api` + `migrate`; bỏ phần phục vụ web.
- Không xóa database/volume cũ ngay.

## Cache, WAF và header

- Pages: `apps/web/public/_headers` đặt HSTS, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, CSP report-only và cache cho `/assets/*`. HTML dùng mặc định của Pages (`max-age=0, must-revalidate`), không khai báo riêng.
- CSP report-only chưa có endpoint nhận báo cáo: xem vi phạm trong console trình duyệt (trên điện thoại cần remote debugging), thêm `report-to` khi có nơi thu thập.
- API: bypass cache cho `api.fanfong.cloud` (API đã trả `no-store`); thêm Cache Rule/`Cache-Control` nếu cần.
- Cloudflare WAF: bật managed rules; rate limit cho `/api/auth/login` (ví dụ 20–30 request/phút/IP) và kiểm tra không chặn upload audio 5 MB.
- Cookie phiên vẫn là `__Host-`, `Secure`, `SameSite=Strict`; `app` và `api` cùng site nên vẫn gửi được.
