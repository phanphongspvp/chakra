# Chuyển PostgreSQL production sang Supabase (Giai đoạn 2)

Hướng dẫn vận hành cho [CHAKRA-59](https://github.com/phanphongspvp/chakra/issues/59) theo [ADR-009](../decisions/ADR-009-cloudflare-supabase-prisma.md). Giai đoạn 2 đã áp dụng trên production ngày 07/11/2026; các bước dưới giữ lại cho lần chuyển dữ liệu thật hoặc làm lại. **Không chạy bước nào trên dữ liệu thật khi chưa được người dùng cho phép rõ ràng.**

## Hiện trạng production (08/11/2026)

- API production dùng Supabase `chakra-prod` qua session pooler, TLS; database bắt đầu trống vì dữ liệu cũ chỉ là test (người dùng xác nhận).
- Gói **Free**: không có scheduled backup, không có PITR, không có thời hạn lưu. Người dùng đã **chấp nhận rủi ro** mất dữ liệu cho mục đích sử dụng cá nhân, chưa có người dùng bên ngoài.
- **Chưa diễn tập rollback** (mục 6). Điều kiện bắt buộc làm lại: trước khi mở cho người dùng khác, hoặc trước khi bỏ PostgreSQL nội bộ (mục 7).
- PostgreSQL nội bộ vẫn chạy trên VPS và là bản sao duy nhất ngoài Supabase; **không bỏ** cho tới khi diễn tập rollback và có backup đã kiểm chứng.
- Phương án bù khi chưa nâng gói: chạy `pg_dump` định kỳ, mã hóa, lưu ngoài Supabase/VPS và thử khôi phục định kỳ. Chưa triển khai.

## Điều kiện trước khi bắt đầu

- Project Supabase đã tạo ở region gần VPS, dùng gói có backup/PITR; không dùng gói miễn phí cho dữ liệu thật. (Ngoại lệ hiện tại: project cá nhân dùng gói Free và đã chấp nhận rủi ro — xem *Hiện trạng production*.)
- Đã tắt Data API/PostgREST nếu không dùng, hoặc bật RLS và không cấp quyền `anon`/`authenticated`. API chỉ dùng role quản trị riêng, không dùng anon key.
- Đã lấy hai connection string từ dashboard, không tự đoán:
  - `DATABASE_URL`: session pooler, có `sslmode=require` (API dùng).
  - `DIRECT_URL`: kết nối trực tiếp (hoặc session pooler nếu VPS không có IPv6), dùng cho migration.
- Đã đo độ trễ VPS → Supabase và chấp nhận được.
- Đã chọn cửa sổ bảo trì ngắn và thông báo người dùng.

## 1. Sao lưu database cũ (bắt buộc)

Chạy trên VPS trong thư mục production:

```bash
umask 077
mkdir -p ~/chakra-backups
chmod 700 ~/chakra-backups
docker compose -f compose.prod.yaml exec -T postgres \
  pg_dump -U chakra -d chakra --format=custom --no-owner --no-privileges \
  > ~/chakra-backups/chakra-$(date -u +%Y%m%dT%H%M%SZ).dump
chmod 600 ~/chakra-backups/*.dump
sha256sum ~/chakra-backups/*.dump
```

- Sao chép file dump ra nơi lưu trữ mã hóa ngoài VPS.
- Thử khôi phục vào database tạm và đếm số dòng trước khi tiếp tục.
- Không đưa dump, connection string hoặc mật khẩu vào Git, log hay issue.

## 2. Tạo schema trên Supabase

Database đích phải trống; Prisma tạo schema từ baseline:

```bash
DATABASE_URL='<session-pooler>' DIRECT_URL='<direct>' pnpm db:migrate
```

Wrapper tự nhận database trống và áp dụng baseline + `session_locks`. Nếu lệnh dừng vì database không trống, dừng lại kiểm tra, không xóa dữ liệu.

## 3. Chuyển dữ liệu (chỉ dữ liệu, không chuyển lịch sử công cụ)

### Nếu dữ liệu production chỉ là dữ liệu test

Khi người dùng xác nhận không cần giữ dữ liệu cũ (trường hợp hiện tại), **bỏ qua bước 3 và 4**: không dump/restore dữ liệu. Giữ nguyên database cũ để rollback, chuyển API sang Supabase, rồi tạo lại tài khoản bằng lệnh trong `README.md`. Không xóa volume/database cũ ngay.

Dừng ghi trước khi dump: dừng API hoặc đặt Caddy trả 503 cho `/api`, để không phát sinh dữ liệu mới trong lúc chuyển.

Chỉ dump dữ liệu của 8 bảng nghiệp vụ. Không dùng `--exclude-table-data` cho `pgmigrations`: `pg_dump` vẫn phát `setval` cho sequence của bảng đó, mà database đích không có sequence này nên restore sẽ dừng.

```bash
docker compose -f compose.prod.yaml exec -T postgres \
  pg_dump -U chakra -d chakra --data-only --no-owner --no-privileges \
  --table=public.users --table=public.user_accounts --table=public.auth_sessions \
  --table=public.conversations --table=public.conversation_turns \
  --table=public.llm_usage --table=public.stt_usage --table=public.tts_usage \
  > ~/chakra-backups/chakra-data-$(date -u +%Y%m%dT%H%M%SZ).sql

# Phải không còn sequence của bảng lịch sử cũ; nếu có thì dừng, không restore.
if grep -q pgmigrations_id_seq ~/chakra-backups/chakra-data-*.sql; then
  echo "dump còn sequence cũ" >&2
  exit 1
fi
```

Khôi phục vào Supabase bằng kết nối trực tiếp. `DIRECT_URL` phải được export trong shell hiện tại (Compose chỉ đọc tệp biến môi trường cho container, không export cho shell):

```bash
: "${DIRECT_URL:?Hãy export DIRECT_URL từ secret manager trước khi restore}"
psql "$DIRECT_URL" -c "SELECT current_database(), current_user"
psql "$DIRECT_URL" -v ON_ERROR_STOP=1 -f ~/chakra-backups/chakra-data-<thời-gian>.sql
```

Kiểm tra database/user ở lệnh thứ nhất phải đúng project Supabase trước khi chạy lệnh restore.

`COPY` giữ nguyên giá trị cột identity, nên phải đặt lại sequence sau khi khôi phục:

```sql
SELECT setval(pg_get_serial_sequence('public.llm_usage', 'id'),
              COALESCE((SELECT max(id) FROM public.llm_usage), 0) + 1, false);
SELECT setval(pg_get_serial_sequence('public.conversation_turns', 'position'),
              COALESCE((SELECT max(position) FROM public.conversation_turns), 0) + 1, false);
```

## 4. Kiểm tra dữ liệu đích

So sánh nguồn và đích (chạy cùng câu truy vấn trên hai database, không in nội dung học tập):

```sql
SELECT 'users' AS t, count(*) FROM public.users
UNION ALL SELECT 'user_accounts', count(*) FROM public.user_accounts
UNION ALL SELECT 'auth_sessions', count(*) FROM public.auth_sessions
UNION ALL SELECT 'conversations', count(*) FROM public.conversations
UNION ALL SELECT 'conversation_turns', count(*) FROM public.conversation_turns
UNION ALL SELECT 'llm_usage', count(*) FROM public.llm_usage
UNION ALL SELECT 'stt_usage', count(*) FROM public.stt_usage
UNION ALL SELECT 'tts_usage', count(*) FROM public.tts_usage
ORDER BY t;
```

Kiểm tra thêm:

- Không có dòng mồ côi (truy vấn `LEFT JOIN ... WHERE ... IS NULL` theo từng khóa ngoại).
- Ràng buộc còn hiệu lực: thử một `INSERT` sai trạng thái phải bị từ chối (`23514`), khóa ngoại sai phải bị từ chối (`23503`).
- Sequence: chèn một lượt mới phải có `position` lớn hơn giá trị lớn nhất hiện có.
- Đăng nhập thử bằng tài khoản do người dùng cấp; không ghi mật khẩu vào log hay issue.

Diễn tập tự động trên máy (không cần Supabase) nằm ở `apps/api/src/db/data-transfer.integration.test.ts`.

## 5. Chuyển API sang Supabase

Trên VPS, chỉ cần sửa tệp env (chmod 600); `compose.prod.yaml` đã đọc hai biến này:

```dotenv
DATABASE_URL=<session-pooler>
DIRECT_URL=<session-pooler hoặc direct>
```

VPS thường chỉ có IPv4: dùng session pooler cho cả hai. Direct chỉ dùng khi VPS có IPv6 hoặc đã bật IPv4 add-on.

- `compose.prod.yaml` đọc `DATABASE_URL`/`DIRECT_URL` từ môi trường; đặt hai biến trong tệp env trên VPS là `api` và `migrate` dùng Supabase, bỏ trống thì dùng PostgreSQL nội bộ.
- Khởi động lại API, chạy smoke test theo thứ tự: đăng nhập, tạo buổi, gửi lượt, lịch sử, STT/TTS bằng fake provider trước, sau đó mới dùng provider thật nếu được phép.
- Kiểm tra kết nối dùng TLS (`sslmode=require`) và log không chứa connection string.

## 6. Quay lại (diễn tập trước khi bỏ database cũ)

**Trạng thái 08/11/2026:** chưa thực hiện. Lý do: dữ liệu hiện chỉ phục vụ cá nhân; Supabase Free không có backup nên rủi ro mất dữ liệu tồn tại độc lập với việc diễn tập; dữ liệu phát sinh sau cutover không có trong PostgreSQL nội bộ. Rủi ro chấp nhận: mất dữ liệu nếu Supabase gặp sự cố và chưa kiểm chứng quy trình quay lại. Làm lại khi mở cho người dùng khác hoặc trước mục 7.

1. Giữ nguyên database cũ và volume trong ít nhất một tuần.
2. Nếu Supabase lỗi: đổi `DATABASE_URL`/`DIRECT_URL` về URL PostgreSQL cũ, khởi động lại API, chạy lại smoke test.
3. Nếu đã phát sinh ghi trên Supabase, phải đồng bộ ngược hoặc chấp nhận mất phần phát sinh; vì vậy phải dừng ghi trước khi chuyển.
4. Ghi lại thời điểm, người thực hiện và kết quả diễn tập rollback vào issue.

## 7. Bỏ PostgreSQL nội bộ (sau khi ổn định)

**Chưa thực hiện** — bị chặn bởi mục 6 (diễn tập rollback) và việc có backup đã kiểm chứng.

Chỉ sau khi dữ liệu khớp, smoke test đạt, backup Supabase đã bật và rollback đã diễn tập:

- Bỏ service `postgres` khỏi `compose.prod.yaml` và cập nhật `deploy.sh`/health check nếu cần.
- Không xóa volume/database cũ ngay; giữ đến khi có quyết định riêng của người dùng.
- Cập nhật `ARCHITECTURE.md`, `README.md` và ADR-009.

## Giới hạn

- Chưa chạy trên Supabase thật; các bước cần tài khoản Supabase, quyền VPS và sự cho phép của người dùng.
- Chưa cấu hình backup/PITR thật. Gói Free hiện tại không có scheduled backup/PITR; rủi ro đã được người dùng chấp nhận cho dữ liệu cá nhân. Trước khi dùng cho người dùng khác phải nâng gói hoặc thêm `pg_dump` định kỳ và thử khôi phục.
- Không chuyển file WAV tạm của TTS sang Supabase Storage (ngoài phạm vi).

## Gỡ lỗi

- `Can't reach database server at db.<ref>.supabase.co:5432`: host direct của Supabase chỉ có IPv6. Dùng chuỗi **session pooler** (IPv4) cho cả `DATABASE_URL` và `DIRECT_URL`, hoặc bật IPv4 add-on của Supabase. Không dùng transaction pooler (cổng 6543) cho Prisma.
- `Authentication failed` hoặc `password authentication failed`: kiểm tra mật khẩu đã mã hóa trong URL và đúng role (`postgres` cho direct, `postgres.<ref>` cho pooler).
- `P3005` hoặc `relation ... already exists`: database đích không trống. Dừng, kiểm tra thủ công; không xóa dữ liệu để chạy lại.
- Wrapper in `PrismaClientInitializationError` kèm mã lỗi và thông điệp đã che URL; không cần in chuỗi kết nối để chẩn đoán.
