# ADR-009 — Chuyển stack sang Cloudflare + Supabase + Prisma

**Trạng thái:** **Đã được người dùng chấp nhận ngày 07/11/2026** cho [CHAKRA-59](https://github.com/phanphongspvp/chakra/issues/59). Giai đoạn 1 (Prisma + baseline + `session_locks`) đã gộp vào `main` qua [PR #60](https://github.com/phanphongspvp/chakra/pull/60) và deploy production. Giai đoạn 2: project Supabase `chakra-prod` đã tạo, baseline + `session_locks` áp dụng qua session pooler; API production đã chuyển sang Supabase ngày 07/11/2026, bắt đầu với database trống (người dùng xác nhận dữ liệu cũ chỉ là test, không dump/restore). Gói Free không có scheduled backup/PITR; người dùng đã chấp nhận rủi ro cho dữ liệu cá nhân. Chưa diễn tập rollback database; PostgreSQL nội bộ vẫn giữ và chưa bỏ. Giai đoạn 3 đã hoàn tất ngày 07/11/2026: web ở Cloudflare Pages (custom domain `app.fanfong.cloud`), API ở `api.fanfong.cloud`, Caddy chỉ còn reverse proxy API; Cloudflare Free dùng managed rules mặc định, rate limit 6 request/10 giây/IP cho `/api/auth/login` và cache bypass `api.*`. Kiểm tra trên điện thoại thật đạt ngày 08/11/2026. Còn lại: backup/PITR hoặc `pg_dump` định kỳ, diễn tập rollback và bỏ PostgreSQL nội bộ khi đủ điều kiện.

**Ngày soạn:** 07/11/2026

**Liên quan:** [`architecture.md`](../../architecture.md) (sơ đồ đích ở thư mục gốc), [`ARCHITECTURE.md`](../architecture/ARCHITECTURE.md), blueprint mục 6.1–6.2, [ADR-002](ADR-002-postgresql.md), [ADR-004](ADR-004-vps-deployment.md), [ADR-008](ADR-008-automatic-production-deploy.md).

> Hai PR trước đây về Cloudflare (#56, #58) đã **đóng, không gộp**. Chúng chỉ được dùng làm dữ liệu tham khảo về hành vi Cloudflare/Caddy, không phải quyết định đã duyệt và không được tự mở lại. PR #56 từng đề xuất tên `ADR-009-cloudflare-proxy.md` nhưng không được gộp; ADR này dùng số 009 cho phạm vi chuyển stack rộng hơn.

## Tóm tắt hướng đã duyệt

Chuyển hệ thống đang chạy sang kiến trúc đích theo từng giai đoạn, mỗi giai đoạn có điểm dừng và cách quay lại:

| Thành phần | Hiện tại | Đã duyệt |
| --- | --- | --- |
| Web | React + Vite, build trong ảnh Caddy trên VPS | Build tĩnh trên GitHub Actions, deploy **Cloudflare Pages**, phân phối qua CDN |
| API | Fastify + `pg` + `node-pg-migrate` trên VPS | Fastify + **Prisma** trên VPS, sau Caddy |
| Cơ sở dữ liệu | PostgreSQL 17 trong Docker trên VPS | **Supabase PostgreSQL** managed, kết nối TLS |
| Edge | DNS Cloudflare (đã chuyển nameserver), chưa cấu hình đầy đủ | Cloudflare quản lý DNS/TLS/WAF/cache cho web và `api.*` |
| Triển khai | VPS build cả ảnh API và web | VPS chỉ build API; web deploy bằng CI lên Pages |

Thứ tự thực hiện: **Giai đoạn 0 (ADR) → 1 (Prisma) → 2 (Supabase) → 3 (Cloudflare Pages + CDN)**. Không gộp nhiều giai đoạn trong một lần phát hành.

## Bối cảnh

Hệ thống đã triển khai M1–M3 và đang chạy thật:

- `apps/web` là React 19 + Vite, build tĩnh và được Caddy phục vụ.
- `apps/api` là Fastify 5, truy cập PostgreSQL bằng driver `pg` và migration SQL của `node-pg-migrate` trong `apps/api/migrations/`.
- `compose.prod.yaml` chạy ba thành phần: Caddy (web + chuyển tiếp `/api`), API và PostgreSQL trong mạng Docker nội bộ.
- GitHub Actions xác minh nguồn phát hành rồi SSH vào VPS; VPS tự build ảnh và triển khai theo [ADR-008](ADR-008-automatic-production-deploy.md).

Yêu cầu của CHAKRA-59 là chuyển sang kiến trúc trong `architecture.md`, bao gồm Cloudflare, Supabase và Prisma nhưng **không mất dữ liệu thật, không gián đoạn kéo dài và có thể quay lại từng giai đoạn**.

## Quyết định nào bị thay thế

Các nội dung sau được thay thế một phần hoặc toàn bộ khi từng giai đoạn được triển khai:

| Nguồn | Nội dung hiện hành | Thay đổi đã duyệt |
| --- | --- | --- |
| Blueprint 6.1 | Một VPS; Docker Compose; Caddy phục vụ PWA; PostgreSQL chỉ truy cập nội bộ | Web chuyển sang Cloudflare Pages; PostgreSQL chuyển sang Supabase; VPS chỉ còn API và Caddy chuyển tiếp |
| Blueprint 6.2 / ADR-008 | VPS build cả `chakra-api` và `chakra-web`, deploy cả hai | VPS chỉ build/deploy API; web build trên CI và deploy Cloudflare Pages |
| ADR-002 | Driver `pg` + `node-pg-migrate`, không dùng ORM | Prisma Client + Prisma Migrate; bỏ `node-pg-migrate` khỏi pipeline |
| ADR-004 | Caddy phục vụ file tĩnh và chuyển tiếp API; PostgreSQL nội bộ | Caddy chỉ chuyển tiếp API; web ở Pages; database do Supabase quản lý |
| ADR-003 | Không bật CORS; trình duyệt gọi API qua proxy cùng nguồn | API mở CORS đúng `APP_ORIGIN` với credentials; kiểm tra `Origin` và cookie phiên `SameSite=Strict` vẫn giữ |
| `ARCHITECTURE.md` | Mô hình một VPS với PostgreSQL nội bộ | Cập nhật khi từng giai đoạn được triển khai; tài liệu hiện hành mô tả hệ thống đang chạy |

ADR-009 **không** thay đổi: nhà cung cấp AI (Gemini theo ADR-005/006/007), hợp đồng HTTP, cơ chế đăng nhập, chính sách không lưu âm thanh lâu dài, hay phạm vi sản phẩm.

## Kiến trúc đích

```mermaid
flowchart TB
  U["Trình duyệt"] -->|HTTPS| CF["Cloudflare: DNS, TLS, WAF, cache"]
  CF -->|"app.domain"| PAGES["Cloudflare Pages: web tĩnh"]
  CF -->|"api.domain"| CADDY["Caddy: reverse proxy API"]
  CADDY --> API["Fastify + Prisma trên VPS"]
  API -->|"TLS; connection pooler"| SB[("Supabase PostgreSQL")]
```

- Web không còn nằm trong image Caddy và không còn được VPS phục vụ.
- API vẫn nằm trên VPS, chỉ nghe trong mạng Docker; Caddy là điểm vào duy nhất từ Cloudflare.
- Database ra khỏi VPS, chỉ API kết nối bằng TLS; không cấp connection string cho trình duyệt.
- Cloudflare đứng trước cả web và API, nên phải xử lý đúng IP người dùng, TLS gốc, cache và WAF.

## Giai đoạn 1 — Prisma

### Phạm vi

- Thêm `prisma`, `@prisma/client` và `apps/api/prisma/schema.prisma`.
- Ánh xạ đầy đủ 8 bảng hiện có: `users`, `user_accounts`, `auth_sessions`, `conversations`, `conversation_turns`, `llm_usage`, `stt_usage`, `tts_usage`.
- Tạo migration baseline từ 9 file SQL hiện có; chạy được trên database trống và database đã có dữ liệu của phiên bản trước.
- Thay toàn bộ truy vấn `pg` trong mã chạy production bằng Prisma Client; giữ nguyên hợp đồng HTTP, xác thực, phân quyền và chống xử lý trùng.
- Giữ `pg` (nếu cần) chỉ trong `devDependencies` cho harness kiểm thử tạo/xóa database; không nhập `pg` trong `apps/api/src` chạy production.
- Sau khi baseline và kiểm thử đạt, xóa dependency `node-pg-migrate` cùng script tạo migration SQL cũ; giữ 9 file SQL làm lịch sử/fixture, không xóa migration đã áp dụng.

### Schema và baseline

Prisma không biểu diễn được đầy đủ một số ràng buộc hiện có. Vì vậy **baseline SQL là nguồn chính xác**, không dựa hoàn toàn vào `prisma db pull`:

- `CHECK` constraints: thứ tự `updated_at >= created_at`, định dạng `username`, `token_hash`, `topic`, `topic_title`, giới hạn độ dài `input`/`answer`, trạng thái `conversation_turns`, `stt_usage`, `tts_usage`, ràng buộc `done` phải có `file_name`/`expires_at`.
- Partial index `llm_usage_open_idx ON llm_usage(session_id, turn_id) WHERE used_tokens IS NULL`.
- Cột identity `conversation_turns.position` và `llm_usage.id`; baseline phải giữ `GENERATED ALWAYS AS IDENTITY`.
- Kiểu thời gian `timestamptz` và độ chính xác mặc định; dùng native type phù hợp (ví dụ `@db.Timestamptz(6)`) để không đổi kiểu.
- Giá trị mặc định `gen_random_uuid()` và `CURRENT_TIMESTAMP`/ngày UTC; dùng `dbgenerated(...)`, **không** dùng `@updatedAt` vì hiện tại không có trigger tự cập nhật.

Quy trình thực hiện:

1. Viết `schema.prisma` ánh xạ bảng/cột/quan hệ, dùng `@@map`/`@map` cho tên snake_case.
2. Tạo một migration baseline duy nhất (ví dụ `20261107000000_baseline`) chứa toàn bộ DDL hiện tại, gồm cả `CHECK` và partial index do Prisma không sinh được.
3. Trên database trống: chạy `prisma migrate deploy`, sau đó chạy toàn bộ kiểm thử tích hợp.
4. Trên database đã có schema/dữ liệu cũ: xác minh schema khớp, rồi `prisma migrate resolve --applied 20261107000000_baseline` để ghi nhận baseline **không chạy lại DDL**; sau đó `prisma migrate deploy` phải báo không có migration chờ.
5. Dùng `prisma migrate diff` và `prisma validate` để đối chiếu; mọi migration mới tạo bằng `migrate dev --create-only` rồi review SQL tay, không để Prisma tự xóa ràng buộc/partial index mà nó không biểu diễn được.
6. Giữ 9 file SQL cũ làm lịch sử/fixture kiểm thử; không sửa nội dung đã áp dụng.

Lưu ý về bảng `pgmigrations`: bảng này là lịch sử của `node-pg-migrate`, không nằm trong schema Prisma. Không chạy `prisma migrate dev` trực tiếp trên database production có bảng này; dùng `migrate diff` từ migration hiện có sang schema để tránh Prisma đề xuất xóa bảng lịch sử. Có thể giữ nguyên bảng làm lịch sử hoặc lưu nội dung vào issue trước khi quyết định xóa; **không xóa dữ liệu người dùng**.

### Lớp truy cập dữ liệu

- `PrismaClient` được tạo một lần khi khởi động, truyền vào `buildApp`/service thay cho `Pool`; đóng bằng `$disconnect()` trong hook `onClose`.
- Các truy vấn đơn giản dùng Prisma Client; các truy vấn cần `SET LOCAL`, khóa advisory hoặc SQL đặc thù dùng `$queryRaw`/`$executeRaw` có tham số.
- Giữ nguyên kiểm tra chủ sở hữu trong mọi truy vấn (ví dụ `where: { id, userId }`) và kiểm tra dữ liệu tại ranh giới HTTP bằng Zod.
- Không đưa kiểu dữ liệu Prisma ra ngoài lớp service; hợp đồng HTTP vẫn dùng schema chung trong `packages/shared`.

### Khóa tuần tự theo buổi — điểm cần quyết định

Hiện tại service giữ một kết nối `pg` trong suốt lượt gửi để lấy `pg_advisory_lock` theo `sessionId`, sau đó mới gọi LLM/STT. Cách này không chuyển trực tiếp sang Prisma Client được, vì Prisma không cung cấp API giữ một kết nối ngoài transaction.

Các phương án:

| Phương án | Cách làm | Ưu điểm | Nhược điểm |
| --- | --- | --- | --- |
| **A. Bảng lease lock (đã duyệt)** | Thêm bảng `session_locks(session_id, token, expires_at)`; acquire/release bằng câu lệnh ngắn, có TTL và token | Không giữ transaction/connection lâu; chịu được process chết; hợp với Prisma và pooler; dễ kiểm thử | Thêm một bảng nội bộ và migration; cần xử lý chờ/lease hết hạn |
| B. Transaction dài + `pg_advisory_xact_lock` | Mở interactive transaction suốt lượt, khóa transaction-scoped | Ít thay đổi schema; giữ nguyên advisory lock | Giữ transaction mở trong lúc gọi AI (có thể 20–35 giây), dễ chạm `idle_in_transaction_session_timeout`, khóa lâu, khó rollback |
| C. Mutex trong bộ nhớ | Khóa theo `sessionId` trong tiến trình API | Đơn giản | Không an toàn khi có nhiều tiến trình/khởi động lại; không đáp ứng chống trùng bền vững |

Chọn **A**: thêm migration `session_locks` riêng sau baseline. Trên database cũ, baseline được `resolve --applied`, rồi migration `session_locks` được áp dụng bình thường. Hành vi người dùng không đổi: một lượt đang xử lý thì lượt khác trong cùng buổi phải chờ hoặc nhận lỗi như hiện tại, và kết quả đã lưu vẫn được dùng lại.

### Migration, Docker và CI

- Pin `prisma`/`@prisma/client` **6.19.3**: Prisma 7 yêu cầu driver adapter `@prisma/adapter-pg` (kéo `pg` vào runtime), trái với tiêu chí không còn `pg` trong mã production. Nâng lên Prisma 7 khi tiêu chí đó được xem xét lại.
- Thêm script Prisma (`db:generate`, `db:migrate`, `db:migration:create`, `db:status`) ở `apps/api`; script gốc `pnpm db:migrate` gọi Prisma Migrate.
- Prisma CLI cần đọc `.env` gốc. Dùng script Node có `--env-file-if-exists=../../.env` (không thêm `dotenv`); không commit `.env`.
- `infra/Dockerfile.api`: chạy `prisma generate` ở stage build và stage runtime (vì runtime cài `--prod`), copy `apps/api/prisma`, cài `openssl` nếu image slim yêu cầu. Đưa `prisma` vào `dependencies` production để migration chạy trong image.
- `compose.prod.yaml`: service `migrate` đổi command sang `node dist/db/migrate-cli.js`; wrapper tự nhận database trống, database Prisma đã có lịch sử, hoặc database cũ có `pgmigrations` + đủ 8 bảng và đúng danh sách cột baseline để `resolve` baseline rồi `migrate deploy`. Thiếu/thừa bảng hoặc cột thì dừng, in rõ chỗ lệch để kiểm tra tay. API vẫn `depends_on` migrate thành công; không tự chạy migration khi khởi động.
- CI: `pnpm db:migrate` áp dụng baseline lên PostgreSQL 17 service; `pnpm test:integration` chạy với Prisma. Thêm bước `prisma validate`/`prisma format --check` nếu phù hợp.

### Kiểm thử

- Chạy lại `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm test:integration`.
- Kiểm thử migration baseline trên database trống: schema, `CHECK`, partial index, identity/sequence.
- Kiểm thử nâng cấp database có dữ liệu: dựng schema cũ từ 9 migration, chèn dữ liệu giả, `resolve` baseline, chạy `migrate deploy`, xác nhận dữ liệu và ràng buộc không đổi.
- Kiểm thử migration wrapper: database trống, database cũ khớp đủ bảng/cột, database cũ thiếu cột phải dừng trước khi ghi nhận baseline, và `prisma migrate diff` từ lịch sử migration sang schema phải rỗng.
- Kiểm thử Giai đoạn 2 trên máy: chép dữ liệu legacy sang database do Prisma tạo, kiểm tra số dòng, khóa ngoại, `CHECK`, sequence và `DIRECT_URL` được dùng cho migration.
- Kiểm thử lớp dữ liệu: tạo/đọc người dùng, phiên, buổi, lượt, hạn mức; kiểm tra chủ sở hữu; kiểm tra chống trùng và khóa theo buổi bằng hai yêu cầu đồng thời.
- Không gọi AI thật; dùng provider giả lập như hiện tại.

### Quay lại

Giai đoạn 1 không đổi schema hiện có (ngoài bảng `session_locks` nội bộ). Nếu API Prisma lỗi, quay lại ảnh `sha-*` cũ; mã `pg` cũ vẫn đọc được schema và bảng `session_locks` không ảnh hưởng. Khi đã có migration Prisma làm đổi schema, mỗi migration phải tương thích ngược một lần phát hành; quay lại ảnh cũ có thể cần migration SQL tương ứng hoặc khôi phục backup.

## Giai đoạn 2 — Supabase

**Tình trạng:** đã deploy production ngày 07/11/2026 theo hướng bắt đầu mới: database Supabase trống, baseline + `session_locks` áp dụng, API kết nối qua session pooler, `db:status` báo schema up to date. Gói Free không có scheduled backup/PITR; người dùng đã chấp nhận rủi ro cho dữ liệu cá nhân. Chưa diễn tập rollback database. Database PostgreSQL nội bộ vẫn giữ và chưa bỏ service `postgres`. Các bước chuyển dữ liệu dưới đây giữ lại cho tương lai nếu cần giữ dữ liệu thật.

### Tạo project và bảo mật

- Tạo project Supabase ở region gần VPS nhất (ví dụ Singapore nếu VPS ở khu vực đó); đo độ trễ API → database trước khi chốt.
- Chọn gói phù hợp với production. Gói miễn phí có thể tạm dừng project khi không hoạt động và giới hạn sao lưu/kết nối; **không dùng gói miễn phí cho dữ liệu thật** nếu chưa xác minh. (Hiện project cá nhân dùng gói Free và đã chấp nhận rủi ro; không áp dụng khi mở cho người dùng khác.)
- Bật TLS bắt buộc; dùng connection string từ dashboard, không tự đoán.
- Giới hạn IP nếu gói hỗ trợ (chỉ IP VPS); nếu không, dùng mật khẩu mạnh, TLS và luân chuyển định kỳ.
- **Tắt Data API/PostgREST nếu không dùng**, hoặc bật RLS và không cấp quyền cho `anon`/`authenticated`. API dự án kết nối bằng role quản trị riêng, không dùng anon key trong web. Đây là lớp bảo vệ bắt buộc vì Supabase có thể expose schema `public` qua PostgREST.
- Không dùng Supabase Auth/Storage trong giai đoạn này; không đưa service role key vào trình duyệt.

### Kết nối và pooler

Dùng **session pooler** cho API và migration trong MVP:

- Session pooler hỗ trợ IPv4 (VPS thường chỉ có IPv4), giữ session affinity và prepared statement; phù hợp với Prisma và các truy vấn `SET LOCAL`.
- Đặt `connection_limit=5`, `pool_timeout` hợp lý và `sslmode=require` trong connection string; khớp với giới hạn pool hiện tại (5 kết nối).
- `DATABASE_URL` là URL session pooler cho API; `DIRECT_URL` là kết nối trực tiếp (hoặc session pooler nếu VPS không có IPv6) cho `prisma migrate deploy`. Kiểm tra `prisma migrate deploy` chạy được qua URL đã chọn trước khi chuyển dữ liệu.
- **Không chọn transaction pooler cho MVP** nếu vẫn dùng advisory lock session-level; transaction pooler cũng cần `pgbouncer=true` và tắt prepared statement. Nếu Giai đoạn 1 chọn lease lock (phương án A), có thể xem xét transaction pooler sau khi đo tải; không đổi trong cùng lần chuyển dữ liệu.

### Chuyển dữ liệu

1. Sao lưu database cũ bằng `pg_dump` (schema + data) ra nơi lưu trữ mã hóa ngoài VPS; thử khôi phục vào database tạm và kiểm tra. Dùng `pg_dump` cùng major version với database nguồn/đích; xác minh phiên bản PostgreSQL của Supabase trước khi chuyển.
2. Chọn cửa sổ bảo trì ngắn; dừng ghi (dừng API hoặc chặn ghi) để không phát sinh dữ liệu mới trong lúc chuyển.
3. Trên Supabase, chạy `prisma migrate deploy` để tạo schema từ baseline (database trống).
4. Chuyển **chỉ dữ liệu** từ database cũ sang Supabase: `pg_dump --data-only --schema=public`, loại trừ `pgmigrations` (bảng lịch sử của công cụ cũ). Restore theo thứ tự phụ thuộc hoặc dùng `pg_restore` với danh sách thứ tự; kiểm tra foreign key.
5. Đặt lại sequence/identity nếu cần; kiểm tra `position` và `llm_usage.id` không trùng.
6. Kiểm tra số dòng từng bảng, khóa chính/ngoại, `CHECK`, index, sequence và đăng nhập thử bằng tài khoản test do người dùng cấp (không ghi mật khẩu vào log/issue).
7. Đổi `DATABASE_URL`/`DIRECT_URL` trong `.env` trên VPS, khởi động lại API, chạy smoke test: đăng nhập, tạo buổi, gửi lượt, lịch sử, STT/TTS với provider giả lập trước, sau đó kiểm tra thật nếu được phép.
8. Giữ database cũ và volume ít nhất một tuần; chỉ bỏ service `postgres` khỏi `compose.prod.yaml` sau khi ổn định và có backup đã kiểm chứng. Không xóa volume ngay.

### Sao lưu và khôi phục

- **Hiện trạng 08/11/2026:** gói Free không có scheduled backup/PITR và không có thời hạn lưu; chưa có `pg_dump` định kỳ. Người dùng đã chấp nhận rủi ro mất dữ liệu cho mục đích sử dụng cá nhân.
- Bật backup/PITR của Supabase nếu gói hỗ trợ; ghi rõ thời hạn lưu và giới hạn. Gói Pro có backup hằng ngày lưu 7 ngày; PITR là add-on trả phí riêng.
- Bổ sung `pg_dump` định kỳ (mã hóa, lưu ngoài Supabase) nếu gói không đủ; kiểm tra khôi phục định kỳ. Đây là phương án bù trước khi mở cho người dùng khác.
- Không đưa connection string, mật khẩu hoặc nội dung dump vào Git, log, ảnh chụp hay issue.

### Quay lại

Giữ database cũ nguyên vẹn và không ghi trong cửa sổ chuyển. Nếu Supabase lỗi, đổi `DATABASE_URL` về database cũ và khởi động lại API. Nếu đã phát sinh ghi trên Supabase, cần đồng bộ ngược hoặc chấp nhận mất phần phát sinh; vì vậy phải dừng ghi trước khi chuyển.

## Giai đoạn 3 — Cloudflare Pages + CDN

**Tình trạng:** đã hoàn tất 3a–3c ngày 07/11/2026. API ở `api.fanfong.cloud` với chứng chỉ Origin CA; CORS cho đúng `APP_ORIGIN`; web ở Cloudflare Pages với custom domain `app.fanfong.cloud`, có `_headers` và SPA fallback mặc định của Pages; workflow có job `Deploy web to Cloudflare Pages` chạy sau khi API deploy xong. Caddy chỉ còn reverse proxy API; `compose.prod.yaml` bắt buộc `API_DOMAIN`. Quy trình chuyển và rollback ở [runbook Cloudflare Pages](../runbooks/cloudflare-pages-cutover.md).

### DNS và TLS

- `app.domain` trỏ Cloudflare Pages (CNAME/Pages custom domain), bật proxy.
- `api.domain` trỏ VPS, bật proxy; Caddy dùng **Cloudflare Origin CA** cho `api.domain` (hoặc chứng chỉ origin hợp lệ khác), Cloudflare đặt SSL/TLS **Full (strict)**. Không dùng Flexible vì sẽ làm mất TLS từ Cloudflare tới origin.
- Tạo hostname riêng cho SSH (ví dụ `deploy.domain`) là bản ghi **A, DNS only**, trỏ IP thật của VPS; cập nhật `DEPLOY_HOST` và `DEPLOY_KNOWN_HOSTS`. Không dùng hostname đang proxy cho SSH — đây là nguyên nhân lỗi deploy đã ghi ở issue #55.
- Tường lửa VPS chỉ mở 80/443 cho dải IP Cloudflare và 22 cho dải IP GitHub Actions (hoặc IP quản trị). Kiểm tra lại dải IP khi Cloudflare công bố thay đổi.

### IP người dùng và giới hạn đăng nhập

Cloudflare đứng trước Caddy nên Caddy thấy IP edge Cloudflare. Đã áp dụng:

- `infra/Caddyfile` chỉ tin header chuyển tiếp từ dải IP Cloudflare (`servers > trusted_proxies static`), lấy IP thật từ `CF-Connecting-IP` (`client_ip_headers`); bật `trusted_proxies_strict` để dự phòng nếu sau này đọc thêm header dạng chuỗi.
- `reverse_proxy` ghi lại `X-Forwarded-For` bằng `{client_ip}`, nên chuỗi header không còn giá trị do client tự gửi. Khi request đi thẳng vào VPS, `{client_ip}` là IP của kết nối thật, không phải header giả.
- API vẫn chỉ đặt `TRUST_PROXY=172.29.0.0/24` (mạng Docker của Caddy), nên `request.ip` là IP người dùng cuối mà không phải tin thêm dải IP công cộng.
- `deploy.sh` chạy `caddy validate` trên image vừa build trước khi thay container; Caddyfile sai sẽ dừng deploy, không gây gián đoạn.
- Làm mới danh sách dải IP khi Cloudflare công bố thay đổi: <https://www.cloudflare.com/ips-v4> và <https://www.cloudflare.com/ips-v6>.
- Kiểm thử: gửi `CF-Connecting-IP` từ proxy tin cậy thì upstream nhận đúng IP đó; gửi `X-Forwarded-For` giả từ kết nối không tin cậy thì upstream nhận IP kết nối thật, nên không né được giới hạn 5 lần/phút.

### Web gọi API

Vì web ở `app.domain` và API ở `api.domain`, trình duyệt thực hiện request cross-origin:

- Thêm CORS trong API: chỉ cho `APP_ORIGIN`, bật credentials, cho phép header `Content-Type` và `X-Audio-Seconds`, xử lý preflight `OPTIONS` **trước** hook xác thực.
- Đổi các lời gọi web sang `credentials: 'include'` và dùng biến build-time `VITE_API_BASE_URL` (mặc định `/api` khi chạy local qua Vite proxy).
- Cookie phiên vẫn là `__Host-chakra-session`, `Secure`, `SameSite=Strict`: `app.domain` và `api.domain` cùng site nên cookie vẫn được gửi; kiểm tra trên điện thoại thật.
- Preview deployment của Pages mặc định ở `<hash>.<project>.pages.dev`, là site khác `app.domain`; cookie `SameSite=Strict` sẽ không được gửi nên đăng nhập thất bại. Chỉ bật preview sau khi gắn custom domain cùng site hoặc chấp nhận kiểm thử preview không cần đăng nhập.
- Giữ kiểm tra `Origin` hiện có để chống CSRF; CORS không thay thế kiểm tra này.
- Phương án thay thế là Worker cùng origin để proxy `/api`; không chọn cho MVP vì thêm một thành phần và cấu hình cookie phức tạp hơn.

### Build và deploy web

- GitHub Actions build `apps/web` và deploy bằng `wrangler pages deploy` (hoặc action chính thức của Cloudflare) lên project Pages; không build web trong image Caddy.
- Chỉ deploy production từ `release-prd`, giữ guard `Verify release source` hiện có. Có thể thêm preview deployment cho PR nếu người dùng muốn; không bắt buộc.
- Secret CI: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`; chỉ cấp quyền tối thiểu cho Pages. Không đưa token vào log.
- Thứ tự deploy: API trước (hợp đồng không đổi, web cũ vẫn dùng được), sau đó web. Nếu web lỗi, API vẫn chạy; nếu API lỗi, quay lại ảnh cũ.
- Quay lại web: chọn deployment Pages trước đó trong dashboard/API; quay lại API: `deploy.sh --rollback <sha-...>`.

### Cache, WAF và header

- Cache static asset có hash dài hạn; `index.html` và file không hash dùng `no-cache`/`must-revalidate`.
- Bypass cache cho `api.domain` (đặc biệt `/auth/*`, `/conversations/*`, `/health`, âm thanh); API đã đặt `Cache-Control: no-store` cho phản hồi xác thực.
- Bật WAF managed rules và rate limit cho endpoint đăng nhập nếu gói Cloudflare hỗ trợ; kiểm tra không chặn upload audio 5 MB, request STT/TTS dài và không chặn nhầm người dùng.
- Security header cho web bằng `_headers` của Pages (HSTS, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`; CSP bắt đầu ở chế độ report-only nếu cần). Caddy giữ header cho API.
- Không thêm `_redirects` kiểu `/* → /index.html 200`: wrangler (bản pin trong repo) coi đây là vòng lặp vô hạn và bỏ quy tắc (`Infinite loop detected ... ignored`), trong khi Pages đã tự trả `index.html` cho đường dẫn không khớp file. Chỉ thêm quy tắc cụ thể nếu sau này cần redirect thật.
- Kiểm tra HTTPS, cache hit/miss, WAF, header và cookie trên điện thoại thật: tải trang, đăng nhập, ghi âm, phát giọng nói.

### Caddy và compose sau chuyển đổi

- `infra/Caddyfile` chỉ còn reverse proxy `api.domain` → `api:3000`; bỏ `root`, `file_server`, `try_files` và phần phục vụ web.
- `infra/Dockerfile.web` (nay là `infra/Dockerfile.caddy`)/image `chakra-web` (nay là `chakra-caddy`) không còn build web; image chỉ giữ Caddyfile để reverse proxy API. `deploy.sh` tự gắn thêm tên `chakra-caddy:<tag>` cho ảnh `chakra-web:<tag>` cũ khi rollback.
- `compose.prod.yaml` còn `caddy` + `api` + `migrate` (và `postgres` chỉ trong giai đoạn chuyển); health check API qua Caddy tại chỗ bằng `--resolve`.
- `deploy.sh`/`deploy.test.sh`/`monitor.sh` cập nhật theo service còn lại; không còn build web trên VPS.

## Biến môi trường và bí mật

| Biến/kho bí mật | Nơi đặt | Ghi chú |
| --- | --- | --- |
| `DATABASE_URL`, `DIRECT_URL` | `.env` trên VPS, chmod 600 | Connection string Supabase; không commit/log |
| `APP_ORIGIN` | `.env` trên VPS | `https://app.domain`; dùng cho cookie và kiểm tra Origin |
| `TRUST_PROXY` | `compose.prod.yaml` | Mạng Docker của Caddy; Caddy ghi IP đã xác minh từ `CF-Connecting-IP` |
| `DOMAIN`, `API_DOMAIN` | `.env`/compose | Tên miền web/API; không chứa bí mật |
| Origin CA cert/key | file trên VPS, mount read-only | Không commit; quyền đọc tối thiểu |
| `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` | GitHub Actions secrets | Quyền tối thiểu cho Pages; không in log |
| `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_SSH_KEY`, `DEPLOY_KNOWN_HOSTS` | GitHub Actions secrets | `DEPLOY_HOST` là host SSH DNS-only/IP thật |
| `GEMINI_API_KEY` | `.env` trên VPS | Giữ nguyên; không chuyển sang Cloudflare/Supabase |

## Thứ tự chuyển và điểm quay lại

| Bước | Thay đổi | Điều kiện qua bước | Quay lại |
| --- | --- | --- | --- |
| 0 | ADR-009 + liên kết tài liệu | Người dùng duyệt ADR | Không có thay đổi mã |
| 1 | Prisma + baseline, API vẫn trên VPS/DB cũ | 4 lệnh gốc + integration + baseline trống/có dữ liệu đạt | Quay lại ảnh API cũ; schema chưa đổi (trừ bảng lock nội bộ) |
| 2 | Supabase, đổi `DATABASE_URL` | Dữ liệu khớp, đăng nhập/smoke test đạt, backup đã kiểm chứng | Đổi URL về DB cũ; giữ DB/volume cũ |
| 3a | API có CORS + Origin CA, web vẫn trên VPS | `api.domain` qua Cloudflare hoạt động, cookie/IP đúng | Quay lại ảnh API cũ; DNS API về trực tiếp nếu cần |
| 3b | Web lên Pages, DNS `app.domain` | Test điện thoại thật đạt | Chuyển DNS về Caddy cũ; chọn deployment Pages trước |
| 3c | Bỏ web khỏi Caddy/compose | Ổn định sau thời gian theo dõi | Khôi phục image/compose cũ nếu còn |

Không triển khai production trong Giai đoạn 0. Các thao tác DNS, tạo project Supabase, tạo token Cloudflare và deploy production phải có sự cho phép rõ ràng của người dùng.

## Phương án đã cân nhắc

- **Giữ `pg` + `node-pg-migrate`:** loại vì yêu cầu CHAKRA-59 là dùng Prisma.
- **Giữ PostgreSQL trên VPS:** loại vì yêu cầu chuyển sang Supabase managed; cũng không giải quyết backup/HA tốt hơn.
- **Cloudflare Tunnel + nginx (PR #58 đã đóng):** có ưu điểm không mở cổng 80/443 và không cần Origin CA, nhưng khác sơ đồ `architecture.md` (Caddy trên VPS) và là hướng đã bị đóng. Có thể xem xét lại như một ADR riêng nếu người dùng muốn đóng hoàn toàn cổng vào VPS.
- **Transaction pooler cho Supabase:** loại cho MVP vì prepared statement bị tắt và advisory lock session-level không an toàn; session pooler đơn giản hơn. Có thể xem xét sau khi có lease lock và đo tải.
- **Worker cùng origin để proxy API:** loại cho MVP vì thêm thành phần; CORS + cookie cùng site đủ cho phạm vi hiện tại.
- **Deploy web tiếp tục trên VPS:** loại vì yêu cầu Cloudflare Pages/CDN và giảm tải build trên VPS 2 GB.

## Hệ quả và rủi ro

- **Prisma không biểu diễn đủ CHECK/partial index:** baseline SQL phải viết tay và review kỹ; nếu bỏ sót, dữ liệu có thể vi phạm ràng buộc cũ.
- **Khóa theo buổi:** phương án lease lock thêm bảng và cần kiểm thử đồng thời/TTL; phương án transaction dài có nguy cơ giữ transaction lâu.
- **Supabase:** giới hạn kết nối/dung lượng, project có thể tạm dừng ở gói miễn phí, region ảnh hưởng độ trễ, backup phụ thuộc gói. Cần chọn gói và đo trước khi dùng dữ liệu thật.
- **Pooler:** session pooler giới hạn số kết nối; transaction pooler không tương thích prepared statement/advisory lock session-level. Phải kiểm tra `migrate deploy` qua URL đã chọn.
- **Cloudflare:** đổi DNS/TLS có thể gây gián đoạn ngắn; Origin CA và Full (strict) cần cấu hình đúng; WAF/cache có thể chặn nhầm upload audio hoặc cache nhầm phản hồi xác thực; IP người dùng có thể sai nếu không tin đúng proxy.
- **SSH deploy:** nếu `DEPLOY_HOST` trỏ hostname đang proxy, deploy sẽ lỗi như issue #55; phải tạo bản ghi DNS-only trước.
- **Cookie/CORS:** cross-origin `api.domain` cần CORS credentials, preflight và `credentials: 'include'`; nếu cấu hình sai, đăng nhập/ghi âm sẽ hỏng dù API vẫn chạy.
- **Hai đích deploy:** API trên VPS và web trên Pages có thể lệch phiên bản; hợp đồng API không đổi và deploy API trước giúp giảm rủi ro, nhưng vẫn cần quy trình rollback riêng.
- **VPS 2 GB:** chỉ còn build API, giảm tải so với build cả web; vẫn cần theo dõi RAM/đĩa.
- **Chi phí và khóa nhà cung cấp:** Supabase/Cloudflare có thể phát sinh phí và ràng buộc riêng; cần chốt gói trước khi chuyển dữ liệu thật.
- **`architecture.md` chưa được Git theo dõi:** sơ đồ đích hiện là file cục bộ; cần người dùng quyết định đưa vào Git khi duyệt ADR để tài liệu không bị thiếu.

## Câu hỏi cần chốt khi triển khai từng giai đoạn

1. **Prisma migration:** dùng Prisma Migrate + baseline từ 9 migration SQL (phương án ưu tiên), hay giữ SQL migration và chỉ dùng Prisma Client?
2. **Khóa theo buổi:** dùng bảng `session_locks` (phương án ưu tiên), hay dùng transaction dài + advisory lock?
3. **Supabase:** đã chốt gói Free cho mục đích cá nhân (không backup/PITR); khi mở cho người dùng khác cần chốt gói trả phí hoặc phương án `pg_dump` định kỳ và giới hạn IP.
4. **Pooler:** dùng session pooler cho MVP (phương án ưu tiên), hay muốn transaction pooler/direct?
5. **Cloudflare:** giữ Caddy + Origin CA (phương án ưu tiên), hay chuyển sang Cloudflare Tunnel/nginx theo hướng PR #58 (đã đóng)?
6. **Web gọi API:** CORS + `credentials: 'include'` (phương án ưu tiên), hay Worker cùng origin?
7. **Tên miền/project:** tên project Pages, `app.domain`, `api.domain`, hostname SSH DNS-only; ai quản lý tài khoản Cloudflare/Supabase?
8. **Cửa sổ bảo trì:** thời điểm và thời lượng chấp nhận được cho Giai đoạn 2.
9. **`architecture.md`:** có đưa file này vào Git cùng ADR-009 không?

## Kiểm chứng của Giai đoạn 0

- Chỉ thay đổi tài liệu; không sửa mã, không đổi compose, không deploy.
- Người dùng đã chấp nhận ADR-009 ngày 07/11/2026; trạng thái tài liệu đã cập nhật từ “đề xuất” sang “đã duyệt”.
- Kiểm tra liên kết nội bộ bằng `pnpm check:agents` và đọc lại diff.
- Giai đoạn 1 đã kiểm chứng trên máy: bốn lệnh gốc, `pnpm test:integration` (76 kiểm thử), baseline trên database trống và database có dữ liệu, migration wrapper cho database cũ (khớp bảng/cột thì nâng cấp, lệch cột thì dừng) và `prisma migrate diff` rỗng. Giai đoạn 2: hỗ trợ `DIRECT_URL`, runbook cutover/rollback, kiểm thử tương thích dữ liệu; project Supabase đã tạo, baseline + `session_locks` áp dụng thành công và `db:status` báo schema up to date. Cutover sẽ bắt đầu với database trống vì dữ liệu cũ chỉ là test. Chưa deploy production.
- Các tiêu chí nghiệm thu của Giai đoạn 2–3 chưa được coi là đạt; sẽ kiểm chứng khi từng giai đoạn được triển khai và người dùng duyệt.

## Tài liệu tham khảo

- [Prisma Migrate](https://www.prisma.io/docs/orm/prisma-migrate)
- [Prisma với Supabase](https://www.prisma.io/docs/orm/overview/databases/supabase)
- [Supabase: kết nối PostgreSQL](https://supabase.com/docs/guides/database/connecting-to-postgres)
- [Cloudflare Pages](https://developers.cloudflare.com/pages/)
- [Cloudflare Origin CA](https://developers.cloudflare.com/ssl/origin-configuration/origin-ca/)
- [Cloudflare Tunnel](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/)
- [PgBouncer features](https://www.pgbouncer.org/features.html)
