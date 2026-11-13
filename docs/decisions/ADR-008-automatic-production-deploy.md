# ADR-008 — Build và triển khai production ngay trên VPS từ nhánh `release-prd`

**Trạng thái:** Đề xuất cho CHAKRA-25. Ngày 31/10/2026 người dùng chấp nhận **guard + quality** thay branch protection và dùng user `phongpv`; đã deploy thật và diễn tập rollback. Chờ review cuối để đóng issue. Thay thế phần dùng GHCR, phần build ảnh trên GitHub Actions và phần triển khai thủ công trong [ADR-004](ADR-004-vps-deployment.md).

**Cập nhật CHAKRA-59 (đã áp dụng Giai đoạn 1–3):** [ADR-009](ADR-009-cloudflare-supabase-prisma.md) đã chuyển web sang Cloudflare Pages: VPS chỉ build/deploy API và Caddy proxy, web build trên GitHub Actions rồi deploy Pages. Guard nhánh `release-prd`, xác minh PR đã gộp và quality check vẫn giữ nguyên; workflow có thêm job `Deploy web to Cloudflare Pages` sau khi API deploy xong.

## Bối cảnh

ADR-004 chọn quy trình: gộp vào `main` → GitHub Actions build ảnh → đẩy GHCR → người dùng SSH vào VPS chạy `deploy.sh <thẻ>`. Quy trình đó đã chạy được ở CHAKRA-12/CHAKRA-19 nhưng vẫn phải deploy tay.

Yêu cầu mới thay đổi cả nguồn build lẫn cách phát hành:

- `main` là nhánh phát triển, nơi chạy kiểm tra.
- `release-prd` là nhánh production.
- Gộp PR vào `release-prd` thì tự động deploy.
- **VPS tự build ảnh Docker** từ mã nguồn mới nhất; GitHub Actions chỉ xác minh và SSH vào VPS. GitHub Actions không build/push ảnh production; GHCR không thuộc pipeline production.

## Quyết định

### Mô hình nhánh và kiểm tra nguồn phát hành

| Nhánh | Vai trò | Quy tắc |
| --- | --- | --- |
| `main` | Phát triển, nhánh mặc định | PR vào `main` chạy `Quality checks`; không build/deploy production |
| `release-prd` | Production | Chỉ nhận gộp từ `main`; gộp xong tự deploy |

Repo là private trên GitHub Free nên không bật được branch protection/ruleset (GitHub trả 403, yêu cầu GitHub Pro hoặc repo public). Thay thế:

- Workflow kiểm tra `GITHUB_REF` phải là `refs/heads/release-prd`.
- Gọi API GitHub để chỉ chấp nhận commit có PR đã gộp với base `release-prd` và head `main`.
- `workflow_dispatch` dùng cùng bước kiểm tra, nên chạy tay trên nhánh khác hoặc trên commit không đến từ PR đã gộp sẽ bị chặn.
- Workflow deploy chạy lại `Quality checks` (workflow tái sử dụng `ci.yml`) trên đúng commit trước khi SSH, nên PR lỗi CI không thể được deploy dù branch protection không khả dụng.
- Guard không chặn được việc push trực tiếp lên nhánh (người có quyền ghi vẫn push được), nhưng push đó không được deploy. Nếu nâng GitHub Pro, nên bật thêm branch protection với required check `Quality checks`.

### Quy trình phát hành

1. Gộp PR vào `release-prd`; GitHub Actions chạy workflow `Deploy production`.
2. Job verify kiểm tra ref và PR đã gộp như trên.
3. Job quality tái sử dụng `ci.yml` để chạy `Quality checks` trên đúng commit sắp deploy.
4. Job deploy SSH vào VPS bằng user `deploy`, chạy `infra/scripts/deploy.sh` tại `DEPLOY_PATH` (mặc định `/opt/chakra`).
5. VPS kiểm tra checkout sạch, đúng nhánh `release-prd`, fetch `origin/release-prd`. Nếu workflow truyền `--expect <sha>`, script so `origin/release-prd` với commit đã xác minh **trước khi merge**; nếu khác, dừng, không merge và không build. Sau merge, HEAD cũng phải đúng commit đó.
6. VPS build `chakra-api` và ảnh Caddy `chakra-caddy` (trước 3c là `chakra-web`) từ mã nguồn vừa fetch, gắn thẻ `sha-<12 ký tự commit>`.
7. VPS chạy migration và cập nhật container bằng Docker Compose.
8. VPS kiểm tra container healthy, `GET /api/health` trả 200 và `GET /api/auth/me` trả 401.
9. Nếu build, cập nhật container hoặc health check thất bại, VPS quay lại thẻ ảnh và compose đã lưu trước đó; không build lại mã cũ.
10. Chỉ khi mọi bước đạt, `.image-tag` mới được ghi thẻ mới.

### Thư mục production trên VPS

`/opt/chakra` (hoặc đường dẫn trong biến `DEPLOY_PATH`) là một git checkout của repo, nhánh `release-prd`:

```text
/opt/chakra/
  .env                        # không commit, chmod 600
  monitor.env                 # không commit, chmod 600
  .image-tag                  # thẻ ảnh đang chạy, không commit
  .deployed-compose.yaml      # compose của lần deploy thành công gần nhất, không commit
  .deploy.lock                # khóa deploy, không commit
  compose.prod.yaml           # file compose production
  infra/scripts/deploy.sh     # script deploy
  infra/scripts/monitor.sh    # script giám sát
```

- `compose.prod.yaml` nằm ở gốc repo để đường dẫn `$DEPLOY_PATH/compose.prod.yaml` đúng với workflow.
- Build context là gốc repo; Dockerfile thật là `infra/Dockerfile.api` và `infra/Dockerfile.caddy` (trước 3c: `infra/Dockerfile.web`).
- Không dùng `docker compose down -v`; volume `chakra_postgres-data` và `chakra_caddy-data` được giữ nguyên.
- File `.env`, `monitor.env`, `.image-tag` và khóa lock không bị Git theo dõi; script không `reset --hard`, không `clean`, không xóa dữ liệu người dùng.

### Git và thay đổi chưa commit

- Script từ chối chạy nếu có thay đổi **tracked** chưa commit; không tự stash, reset hay xóa.
- Chỉ fetch và `merge --ff-only origin/release-prd`; nếu nhánh phân kỳ thì dừng và yêu cầu can thiệp tay.
- Chỉ chạy khi đang ở nhánh `release-prd`; không tự checkout nhánh khác.
- File chưa được theo dõi (`.env`, `monitor.env`, `.image-tag`, ...) được giữ nguyên.

### Build và cập nhật container

- Compose đặt `image: chakra-api:${IMAGE_TAG}` và `image: chakra-caddy:${IMAGE_TAG}` (trước 3c: `chakra-web`) với `build:` trỏ tới hai Dockerfile thật; `pull_policy: never` để không kéo ảnh production từ registry.
- Script chạy `docker compose build api caddy` trước khi thay container; build lỗi thì container đang chạy không bị đổi.
- Sau khi build, `docker compose up -d --remove-orphans --wait` áp dụng migration và cập nhật API/Caddy. PostgreSQL không bị tạo lại nếu cấu hình không đổi.
- Ảnh cũ vẫn còn trên máy với thẻ `sha-...` để quay lại; không tự xóa ảnh.
- Hai package GHCR của pipeline cũ (`chakra-api`, `chakra-web`) không còn thuộc production và đã xoá ngày 10/11/2026; rollback chỉ dùng ảnh có sẵn trên VPS, không kéo từ registry.

### Health check

Deployment chỉ thành công khi đồng thời đạt:

- container `postgres` và `api` ở trạng thái `running healthy`, `caddy` đang chạy, container migration thoát mã 0;
- `https://<DOMAIN>/api/health` trả 200;
- `https://<DOMAIN>/api/auth/me` trả 401 khi không có cookie.

Health check chạy trên VPS, dùng `--resolve <DOMAIN>:443:127.0.0.1` để kiểm tra Caddy tại chỗ.

### Quay lại

- Trước khi thay container, script dùng `.deployed-compose.yaml` — bản compose của lần deploy thành công gần nhất (nếu chưa có thì lưu compose hiện tại) — và đọc thẻ đang chạy từ `.image-tag`. Sau khi deploy thành công, file này được cập nhật bằng compose mới.
- Khi lỗi, script chạy `docker compose up` với **thẻ cũ và compose cũ**, không build lại.
- Nếu rollback đạt health check: ghi `.image-tag` về thẻ cũ, báo deployment thất bại nhưng rollback thành công, workflow đỏ.
- Nếu không có ảnh cũ, ảnh cũ bị thiếu hoặc rollback không đạt health check: báo cần can thiệp tay và không ghi nhận deploy thành công.
- Quay lại thủ công: `./infra/scripts/deploy.sh --rollback <sha-...>` (dùng compose hiện tại, không fetch/build).

### Chống chạy chồng

- GitHub Actions dùng `concurrency: production-deploy`, không hủy lần đang chạy.
- Trên VPS, script giữ khóa `flock` tại `.deploy.lock`; lần chạy thứ hai thoát mã 3 thay vì chen vào.
- Deploy thủ công trong lúc Actions đang chạy cũng bị khóa này chặn.

### Bí mật và quyền

GitHub Actions cần các secret, chỉ truyền vào bước dùng chúng:

| Secret | Nội dung |
| --- | --- |
| `DEPLOY_HOST` | Tên miền hoặc IP VPS |
| `DEPLOY_USER` | User chạy deploy; hiện dùng `phongpv` (có `sudo`, thuộc nhóm `docker`), không phải `root` |
| `DEPLOY_SSH_KEY` | Khóa riêng SSH chỉ dùng cho CI |
| `DEPLOY_KNOWN_HOSTS` | Host key VPS đã xác minh fingerprint |

- `GEMINI_API_KEY` không phải GitHub Secret của workflow deploy: container API nhận khóa từ `.env` trên VPS qua `compose.prod.yaml`. Khóa không nằm trong repo, ảnh Docker hay log.
- Không dùng `StrictHostKeyChecking=no`; host key được ghim.
- Từ chối `DEPLOY_USER=root` và kiểm tra tên user hợp lệ.
- Khóa CI được ghi vào file quyền 600 và xóa ở bước cuối.
- VPS cần quyền **đọc** repo để `git fetch`: dùng deploy key chỉ đọc gắn với user `phongpv`, hoặc PAT chỉ đọc. Khóa này nằm trên VPS, không nằm trong GitHub Secrets của workflow deploy.
- User `phongpv` thuộc nhóm `docker` và có `sudo`, tương đương quyền root trên máy; đây là đánh đổi đã được người dùng chấp nhận cho MVP. Tạo user `deploy` riêng là cải tiến sau.
- Chưa giới hạn `from=` theo dải IP GitHub Actions trong `authorized_keys`; ghi nhận là giới hạn bảo mật còn lại.

### Luân chuyển và thu hồi khóa CI

1. Tạo khóa mới trên máy tin cậy.
2. Thêm public key mới vào `authorized_keys` của user deploy.
3. Cập nhật `DEPLOY_SSH_KEY` bằng private key mới.
4. Chạy thử workflow hoặc SSH bằng khóa mới.
5. Gỡ public key cũ khỏi `authorized_keys`, xóa private key cũ, kiểm tra log workflow không lộ khóa.

Khi nghi ngờ lộ khóa: gỡ public key khỏi `authorized_keys` ngay, cập nhật secret mới, kiểm tra phiên SSH/log bất thường. Không commit private key hoặc gửi qua chat.

### Điều chỉnh so với blueprint

Blueprint mục 6.2 mô tả GitHub Actions build và GHCR. Yêu cầu CHAKRA-25 thay đổi phần **production** sang build trên VPS và bỏ GHCR; CI vẫn chạy trên GitHub. Ghi chú này cần người dùng xác nhận khi review.

## Phương án đã cân nhắc

- **Giữ GHCR:** loại vì yêu cầu mới cấm GHCR trong pipeline production.
- **Build trên GitHub rồi copy ảnh sang VPS:** loại vì vẫn cần registry hoặc truyền ảnh, không phải build tại VPS.
- **Watchtower tự pull:** loại vì không kiểm soát thời điểm, không xác minh PR và khó rollback theo thẻ.
- **Deploy thủ công:** loại vì không giải quyết mục tiêu tự động hóa.

## Hệ quả và rủi ro

- VPS 2 GB RAM có thể chậm hoặc hết RAM khi build Node/pnpm; cần theo dõi và có thể thêm swap/ổ đĩa. Đây là rủi ro chính của mô hình build tại chỗ.
- Build dùng thêm CPU/đĩa và có thể làm chậm ứng dụng trong lúc deploy.
- Ảnh cũ tích lũy trên VPS; cần dọn thủ công có kiểm soát để vẫn giữ được bản rollback.
- Migration chỉ đi tiến; rollback ảnh không hoàn tác migration, nên migration mới phải tương thích ngược một lần phát hành.
- Lần deploy đầu tiên chưa có ảnh local cũ để rollback; các lần sau dùng `.image-tag` và `.deployed-compose.yaml` để quay lại.
- Nếu SSH rớt giữa lúc build, workflow báo lỗi dù VPS có thể vẫn đang chạy script; cần kiểm tra `.image-tag` và container trước khi chạy lại.
- Guard không thay thế branch protection: người có quyền ghi vẫn sửa được workflow; người dùng đã chấp nhận guard + quality thay branch protection cho MVP.
- Dùng user `phongpv` (có `sudo`) thay user deploy riêng; chấp nhận cho MVP, cần tạo user riêng nếu siết bảo mật.
- Docker Compose phải từ 2.20 trở lên; script từ chối phiên bản cũ trước khi build.
- Production bắt buộc `GEMINI_API_KEY` trong `.env`; thiếu khóa thì bước `docker compose up` dừng và script coi là deploy lỗi (có rollback nếu còn ảnh cũ). Đây là chủ ý để không âm thầm quay về provider giả.
- Script đang chạy là bản từ checkout **trước** khi fetch; thay đổi `deploy.sh` chỉ có hiệu lực từ lần deploy sau. Vì vậy lần đầu phải clone `release-prd` sau khi PR của CHAKRA-25 đã được gộp, để VPS có script hỗ trợ `--expect`.

## Kiểm chứng

- `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm test:integration`.
- `actionlint` cho workflow.
- Shellcheck cho `deploy.sh`.
- Kiểm thử script deploy bằng harness giả lập: deploy thành công, build lỗi, health lỗi, `auth/me` trả 200, rollback thành công, rollback lỗi, thiếu ảnh cũ, Compose cũ, cây bẩn, sai nhánh, khóa đồng thời, rollback thủ công.
- Kiểm tra guard với commit thật và JSON mô phỏng cho merge commit/squash merge; workflow deploy tái sử dụng `ci.yml` để chạy `Quality checks` trên đúng commit.
- Deploy tự động thật: run `41190261812` thành công; ảnh `sha-3b9118b10112`; health 200 và `/api/auth/me` 401.
- Diễn tập rollback thủ công về `sha-f79239ad4f3b`: health đạt, `.image-tag` đổi đúng, deploy lại bản mới đạt; PostgreSQL không bị tạo lại.
- Nhánh tự động rollback khi health lỗi mới chỉ được kiểm bằng harness, chưa kích hoạt trên production.
