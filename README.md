# AI Speaking Companion

Ứng dụng luyện nói tiếng Anh, ưu tiên sử dụng trên điện thoại. Repo đã hoàn thành **MVP (mốc M1–M3)**: đăng nhập riêng, hội thoại văn bản và giọng nói với AI, chủ đề hằng ngày, gợi ý tăng dần, góp ý cuối buổi, lịch sử/ghi chú/tiến bộ và PWA cài được. Bản production: web **https://app.fanfong.cloud**, API **https://api.fanfong.cloud**. Hướng dẫn dưới đây dùng cho máy phát triển; giới hạn còn lại nằm ở [Phạm vi và review](#phạm-vi-và-review).

## Ngôn ngữ của dự án

Tài liệu, yêu cầu, issue (phiếu công việc), PR (đề xuất gộp thay đổi), báo cáo và trao đổi với chủ dự án dùng **tiếng Việt dễ hiểu**. **Thông điệp commit dùng tiếng Anh**, ngắn gọn theo [quy tắc commit và mã ticket](docs/COMMIT-RULES.md). Tên kỹ thuật, đường dẫn, lệnh và định danh trong mã giữ nguyên. Quy tắc ngôn ngữ chi tiết nằm trong [AGENTS.md](AGENTS.md). Phần hội thoại và bài tập tiếng Anh tuân theo thiết kế học tập của sản phẩm.

## Công cụ cần có

- Node.js **24.7.0 hoặc bản 24.x mới hơn**; `.node-version` ghi phiên bản cơ sở đã kiểm tra.
- pnpm **10.18.2**; trường `packageManager` cố định phiên bản này.
- Kết nối tới kho gói npm công khai khi cài lần đầu. Không cần tài khoản, thông tin đăng nhập hoặc khóa API AI.
- Docker Engine và Docker Compose v2 để chạy PostgreSQL phát triển/kiểm thử.

Nếu có Corepack, chạy `corepack enable` để sử dụng phiên bản pnpm đã chỉ định. Nếu không, cài pnpm 10.18.2 bằng công cụ quản lý Node bạn đang dùng.

## Cài đặt và chạy

Tại thư mục gốc của repo:

```bash
pnpm install
pnpm setup:hooks
cp .env.example .env
pnpm db:up
pnpm db:migrate
pnpm dev
```

`pnpm setup:hooks` bật Git hook chung của repo cho bản clone hiện tại (xem [Chặn commit bằng Git hook](#chặn-commit-bằng-git-hook)). Chạy lại lệnh này sau khi clone repo mới; lệnh chỉ đổi cấu hình Git cục bộ, không ảnh hưởng người khác.

`pnpm dev` biên dịch gói dữ liệu dùng chung, sau đó đồng thời chạy trình theo dõi thay đổi của gói này, API và Vite. Nhấn Ctrl+C để dừng.

| Thành phần | Địa chỉ trên máy | Kết quả mong đợi |
| --- | --- | --- |
| Web | http://localhost:5173 | Trang AI Speaking Companion; đăng nhập rồi mở **Hồ sơ** để xem “API đã kết nối” |
| API | http://localhost:3000/health | HTTP 200, `{"status":"ok"}` |
| Kết nối qua Vite | http://localhost:5173/api/health | Cùng phản hồi kiểm tra hoạt động của API |

Trình duyệt gọi `/api/health`. Vite bỏ phần `/api`, rồi chuyển yêu cầu tới `127.0.0.1:3000`. Cơ chế chuyển tiếp này được gọi là **proxy**. Chạy trên máy cá nhân không cần thêm thư viện CORS hay tên miền dùng thật. Trang web dùng schema Zod chung để kiểm tra cấu trúc phản hồi. Khi lỗi mạng, lỗi HTTP, dữ liệu sai hoặc chờ quá năm giây, mục **Kết nối API** trong **Hồ sơ** hiển thị “API không khả dụng”. Nút “Kiểm tra lại” cho phép kiểm tra lại thủ công.

API cần `DATABASE_URL` ở môi trường hoặc `.env` gốc. Sao chép `.env.example` chỉ khi chưa có `.env`; nếu đã có, thêm các biến cần thiết, không ghi đè cấu hình riêng. Cổng API/web có giá trị mặc định và có thể đổi trong `.env`; biến môi trường đã đặt trong cửa sổ dòng lệnh được ưu tiên. `API_HOST` mặc định chỉ cho phép truy cập nội bộ máy; cần giữ API truy cập được qua `127.0.0.1` để proxy hoạt động. Không đặt bí mật vào biến bắt đầu bằng `VITE_`, vì trình duyệt có thể đọc các biến này. Git bỏ qua file `.env` thật.

## PostgreSQL và migration

Compose phát triển dùng PostgreSQL `17.11-bookworm`, chỉ mở `127.0.0.1:55432`, database `chakra` và volume `chakra-dev_postgres-data`. Tài khoản/mật khẩu minh họa trong Compose và `.env.example` chỉ dùng trên máy cá nhân. Production dùng PostgreSQL managed trên Supabase; xem phần Triển khai production bên dưới. `pnpm db:stop` dừng database; `pnpm db:up` chạy lại và giữ dữ liệu trong volume. Không dùng `docker compose down -v` với volume cần giữ. Nếu cổng 55432 bị chiếm, sửa cổng host trong Compose và hai URL tương ứng trên máy.

`DATABASE_URL` chỉ dành cho backend và lệnh migration. API dùng Prisma Client, kiểm tra kết nối trước khi mở cổng và đóng client khi dừng. `/health` vẫn trả trạng thái của API, chưa kiểm tra database sau khởi động. Schema và migration Prisma nằm ở `apps/api/prisma/`; 9 file SQL cũ trong `apps/api/migrations/` được giữ làm lịch sử/fixture. Mã API chạy production không nhập `pg`; gói này chỉ còn là devDependency cho harness kiểm thử tạo/xóa database. Xem [ADR-002](docs/decisions/ADR-002-postgresql.md) cho lựa chọn ban đầu và [ADR-009](docs/decisions/ADR-009-cloudflare-supabase-prisma.md) cho hướng chuyển Prisma.

Các lệnh chạy từ thư mục gốc:

```bash
pnpm db:migration:create describe-change
# Sửa SQL trong apps/api/prisma/migrations/<thời-gian>_describe-change/migration.sql.
pnpm db:migrate
```

`db:migrate` đọc `.env` gốc và chạy Prisma Migrate. Với database trống, baseline tạo toàn bộ schema; với database production cũ có `pgmigrations` và đủ 8 bảng, wrapper kiểm tra danh sách cột khớp baseline rồi mới ghi nhận baseline là đã áp dụng và chạy migration tiếp theo; nếu thiếu/thừa bảng hoặc cột, lệnh dừng và in rõ bảng/cột lệch để kiểm tra thủ công. Lịch sử Prisma nằm trong `_prisma_migrations`. Chạy lại khi đã cập nhật sẽ không áp dụng thêm migration. Không sửa hoặc đổi tên migration đã chia sẻ/áp dụng; thêm migration mới để cập nhật tiếp. API không tự chạy migration. Review SQL và thử trên database tạm có dữ liệu trước khi áp dụng; không đưa dữ liệu riêng tư vào SQL migration. Không có lệnh reset database sử dụng thật trong quy trình này.

Khi database là Supabase (production hiện tại), đặt `DATABASE_URL` là session pooler cho API và `DIRECT_URL` là kết nối trực tiếp cho migration; để trống `DIRECT_URL` thì migration dùng `DATABASE_URL` như hiện tại. Quy trình sao lưu, chuyển dữ liệu, kiểm tra và rollback ở [runbook Supabase](docs/runbooks/supabase-cutover.md).

Nếu kết nối lỗi, kiểm tra PostgreSQL đã chạy, tên database và biến môi trường mà không in chuỗi kết nối. Nếu migration lỗi, CLI báo thất bại và không in SQL/thông tin xác thực; đối chiếu file migration và bảng `_prisma_migrations` (hoặc `pgmigrations` của bản cũ) bằng kết nối quản trị riêng. Migration trong transaction lỗi sẽ rollback; kiểm tra nguyên nhân trước khi thử lại, không xóa lịch sử hoặc đánh dấu giả đã chạy. Khi thay đổi đã áp dụng cần sửa, tạo migration tiếp theo; thao tác có thể mất dữ liệu cần kế hoạch và quyền riêng.

Chuẩn bị database nền cho kiểm thử một lần sau khi khởi động PostgreSQL:

```bash
docker compose -f infra/compose.yaml exec -T postgres createdb -U chakra chakra_test
pnpm test:integration
```

Nếu `chakra_test` đã tồn tại thì bỏ qua lệnh `createdb`, không xóa database. `TEST_DATABASE_URL` trong `.env.example` trỏ tới database này. Kiểm thử yêu cầu tên database nền kết thúc bằng `_test` và tài khoản có quyền `CREATE DATABASE`; mỗi lần chạy tạo database UUID riêng, chỉ xóa database vừa tạo. Không trỏ tới dữ liệu sử dụng thật. Thiếu PostgreSQL/cấu hình hoặc migration lỗi làm lệnh thất bại, không bỏ qua kiểm thử. Kiểm thử bao phủ tạo/đọc người dùng, ràng buộc, baseline trên database trống và database có dữ liệu, session lock và đóng Prisma Client. Dữ liệu test hoàn toàn giả; không gọi AI thật.

## Đăng nhập và đăng ký

CHAKRA-10 dùng tên tài khoản + mật khẩu do chủ hệ thống cấp. Từ CHAKRA-148, người dùng tự đăng ký bằng email `@gmail.com`: nhập email, xác minh mã OTP, rồi mới đặt mật khẩu; sau đó đăng nhập bằng chính email đó; nút đăng nhập Google thuộc đợt 2 và chưa triển khai. Tài khoản CLI cũ vẫn đăng nhập bằng tên, giữ nguyên UUID và dữ liệu. Chạy `pnpm db:migrate` trước khi khởi động API để thêm tài khoản/phiên và bảng đăng ký; migration giữ nguyên dữ liệu người dùng cũ. Không có giao diện quản trị người dùng. Xem [ADR-003](docs/decisions/ADR-003-private-login.md) và [ADR-013](docs/decisions/ADR-013-public-registration.md) để review chính sách bảo mật.

`APP_ORIGIN` là nguồn giao diện chính xác, không có dấu `/` cuối, mặc định phát triển `http://localhost:5173`. Khi đổi cổng/địa chỉ web cần đổi giá trị này và khởi động lại API. Production yêu cầu khai báo HTTPS; HTTP chỉ được phép trên localhost ngoài production. Web cùng origin gọi API qua proxy; khi web ở origin khác (Cloudflare Pages), API chỉ mở CORS cho đúng `APP_ORIGIN`. Production đã chạy HTTPS qua Cloudflare; xem phần Triển khai production bên dưới.

Cấp tài khoản từ terminal Bash/Zsh. Mật khẩu 15–128 ký tự, tên tài khoản 3–32 ký tự gồm chữ thường, số, `.`, `_`, `-`. Đọc mật khẩu ẩn rồi truyền qua stdin để tránh ghi mật khẩu vào lịch sử hoặc đối số tiến trình:

```bash
read -rs chakra_password
printf '%s' "$chakra_password" | pnpm account:create learner_a
unset chakra_password
```

Lệnh `read` chờ nhập mật khẩu và Enter mà không hiển thị ký tự; chỉ chạy trong terminal tương tác. Để cấp đăng nhập cho người dùng cũ và giữ liên kết dữ liệu, thêm UUID sau tên: `pnpm account:create learner_a <user-uuid>` (vẫn nhận mật khẩu qua stdin). Không cấp thêm tài khoản nếu tên hoặc UUID đã có thông tin đăng nhập; thao tác lỗi không tạo người dùng thừa. Chỉ dùng tài khoản giả trên database tạm khi kiểm thử.

Vô hiệu hóa tài khoản bằng `pnpm account:disable learner_a`. Dữ liệu người dùng được giữ lại; mọi phiên của tài khoản bị từ chối ở yêu cầu kế tiếp. Hiện chưa có lệnh khôi phục/đổi mật khẩu hay tự phục vụ qua email; không sửa trực tiếp hash để bỏ qua quy trình.

Gán email nhắc học cho tài khoản CLI bằng `pnpm account:email learner_a learner@example.com`. Email này do chủ hệ thống nhập và **chỉ** dùng cho nhắc học; không dùng để đăng nhập hay khôi phục mật khẩu. Email của tài khoản tự đăng ký thì đã xác minh OTP nên dùng được để đăng nhập.

| API backend | Quyền và hành vi |
| --- | --- |
| `GET /health` | Công khai, kiểm tra API |
| `POST /auth/login` | Công khai; JSON `{identifier, password}` với `identifier` là tên tài khoản hoặc email đã xác minh, Origin đúng APP_ORIGIN; 5 lần/phút/IP; trả hồ sơ hiện tại và thời điểm phiên hết hạn |
| `POST /auth/register` | Công khai; JSON `{email}` chỉ email `@gmail.com`; email đã có tài khoản trả `409` kèm thông báo dùng email khác; email mới trả `202` và gửi mã; 5 lần/phút/IP, cách nhau 60 giây và tối đa 3 lần/giờ/email |
| `POST /auth/register/resend` | Công khai; JSON `{email}`; 3 lần/phút/IP, cách nhau 60 giây và tối đa 3 lần/giờ/email; cấp mã mới và huỷ token cũ (để phục hồi khi tải lại trang) |
| `POST /auth/register/verify` | Công khai; JSON `{email, code}`; 10 lần/phút/IP; mã đúng trả `{verificationToken}` (10 phút, dùng một lần), **chưa** tạo tài khoản hay phiên; sai/hết hạn/quá 5 lần trả 400 |
| `POST /auth/register/complete` | Công khai; JSON `{email, verificationToken, password, consent: true}`; 5 lần/phút/IP; tạo tài khoản, lưu mốc đồng ý, tạo phiên; token sai/hết hạn/đã dùng trả 400 |
| `GET /auth/me` | Phiên hợp lệ; chỉ trả `user.id`, `user.username`, `user.createdAt` của chính mình và `expiresAt` |
| `POST /auth/logout` | Phiên hợp lệ, Origin đúng và JSON `{}`; xóa phiên trên máy chủ, xóa cookie, HTTP 204 |
| `GET/PATCH /reminders` | Phiên hợp lệ; PATCH cần Origin đúng và JSON; đọc/ghi tùy chọn nhắc email của chính mình |
| `GET/POST /reminders/unsubscribe` | Công khai bằng token trong email; GET chỉ hiện xác nhận, POST mới tắt nhắc |

Trên web thêm tiền tố `/api`. Mọi API còn lại mặc định yêu cầu đăng nhập; không có API đọc/danh sách/cập nhật người dùng khác. Không nhận `userId` từ client làm quyền truy cập. API trả 401 khi phiên thiếu/giả/hết hạn/thu hồi; lỗi đăng nhập không phân biệt tài khoản không tồn tại, sai mật khẩu hoặc bị vô hiệu hóa. API trả 403 khi POST thiếu/sai Origin; giới hạn thử trả 429 và `Retry-After`. Đăng ký chỉ nhận email; email đã có tài khoản trả `409` để người dùng chọn email khác (quyết định sản phẩm ngày 23/11/2026, thay quy tắc chống dò email cũ). Mã OTP và token xác minh chỉ lưu băm; mã hết hạn sau 10 phút, sai 5 lần thì huỷ; token xác minh hết hạn sau 10 phút và dùng một lần. Mật khẩu chỉ được gửi ở bước hoàn tất, sau khi OTP đúng.

Phiên hết hạn tuyệt đối sau 8 giờ, token ngẫu nhiên chỉ giữ trong cookie `HttpOnly`, `SameSite=Strict`, Path `/`; PostgreSQL chỉ lưu SHA-256 của token. HTTPS thêm `Secure` và dùng tên `__Host-chakra-session`, localhost HTTP dùng `chakra-session`. Đăng nhập thay token cũ của trình duyệt, đăng xuất thu hồi phía máy chủ. Không lưu token hoặc hồ sơ vào localStorage; tất cả phản hồi API có `Cache-Control: no-store`. Giao diện xóa dữ liệu khi tới hạn và kiểm tra lại phiên khi quay lại tab. Nếu đăng xuất lỗi mạng, giao diện báo chưa thu hồi và cho thử lại.

Mật khẩu được băm Argon2id; không ghi mật khẩu, cookie hoặc token vào log. Giới hạn đăng nhập lưu trong RAM của một API và mất khi khởi động lại; hiện chỉ chạy một container API nên cách này phù hợp. Production đặt `TRUST_PROXY` đúng mạng Docker của Caddy để lấy IP thật do Cloudflare gửi; không bật tin mọi header chuyển tiếp. Mọi API tài nguyên kiểm tra chủ sở hữu tại truy vấn, kèm kiểm thử A/B.

Thư OTP dùng chung lớp gửi email với nhắc học (`apps/api/src/email/`) nhưng không gắn header huỷ đăng ký. Phát triển dùng `EMAIL_PROVIDER=fake`: API không gửi thư thật nên không đọc được mã; muốn thử tay hãy dùng `resend` với khóa thật. Production phải đặt `EMAIL_PROVIDER=resend` và `RESEND_API_KEY`, nếu không API vẫn chạy nhưng ghi cảnh báo và không gửi được mã xác minh. Domain gửi cần SPF/DKIM đã xác minh để OTP không vào spam.

## Kiểm tra chất lượng

Chạy đủ bốn lệnh từ thư mục gốc:

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

- **Lint:** kiểm tra quy tắc viết mã bằng ESLint ở các gói và file cấu hình gốc, gồm quy tắc về hướng nhập mã giữa các phần.
- **Giới hạn mã nguồn:** với `apps/*/src` và `packages/*/src`, một file không quá **500 dòng** (không tính dòng trống và chú thích) và mỗi hàm không vượt **độ phức tạp 15**. File kiểm thử và thư mục `src/test` được miễn hai giới hạn này.
- **Typecheck:** kiểm tra kiểu dữ liệu bằng TypeScript ở chế độ chặt, gồm cả mã kiểm thử và cấu hình Vite.
- **Test:** kiểm thử schema dùng chung, API qua Fastify `inject` và trạng thái kết nối của giao diện với phản hồi giả lập. Không cần mở cổng mạng hay gọi AI thật.
- **Test tích hợp:** chạy thêm `pnpm test:integration` với PostgreSQL đã chuẩn bị như trên. Lệnh này được CI bắt buộc chạy riêng; bốn lệnh gốc không thay thế kiểm thử tích hợp.
- **Test script deploy:** `bash infra/scripts/deploy.test.sh` chạy harness với `git`/`docker`/`curl`/`flock` giả lập; không cần VPS, Docker hay dữ liệu thật.
- **Kiểm tra giao diện đã render:** `pnpm check:ui` biên dịch gói chung/web, mở `vite preview` ở cổng 4173, rồi quét **5 màn hình** (Đăng nhập, Trang chủ, Luyện tập, Lịch sử, Hồ sơ) ở 320/390/1280 bằng cách bấm tab/rail thật và một lượt mở trực tiếp URL từng màn hình sau đăng nhập. Mỗi lượt chạy `axe-core` (WCAG A/AA, impact critical/serious), kiểm tra tràn ngang, chữ chức năng dưới 11px, request tới `fonts.googleapis.com`/`fonts.gstatic.com` và font/ảnh 404; tổng cộng 98 lượt cho cả trạng thái rỗng, lỗi tải, ngoại tuyến, nhận xét sẵn sàng/đang tạo, lượt gửi lỗi, đang tải bản ghi, mic bị chặn, bản dịch, đổi chủ đề, chọn thời lượng, thẻ quay lại, deep link, màn Đăng ký, Nhập mã xác minh và Tạo mật khẩu (CHAKRA-148). Lần đầu cần `pnpm exec playwright install chromium` hoặc đặt `CHROME_PATH` trỏ tới Chrome có sẵn; trên máy đã có trình duyệt, lệnh mất khoảng 1–2 phút. Lỗi P0 làm lệnh trả mã 1; từ CHAKRA-108 job CI `Rendered UI checks` đã bỏ `continue-on-error` nên P0 làm job đỏ và chặn bước deploy production gọi lại `ci.yml`. Lệnh chỉ dùng fixture cố định trong `scripts/ui-fixtures.mjs`, không kết nối API/AI/PostgreSQL. Hai trạng thái ghi âm dùng stub `getUserMedia` trả âm thanh tổng hợp từ WebAudio và giữ request tải bản ghi không phản hồi, nên không cần micro hay âm thanh thật. Phần chưa tự động hóa (focus, `prefers-reduced-motion`, zoom 200%, i18n, chất lượng âm thanh thật) vẫn phải kiểm tra tay theo `chakra-verify-change`.
- **Build:** tạo mã JavaScript và khai báo kiểu cho gói chung, mã JavaScript cho API và file web tĩnh trong thư mục `dist/` tương ứng. Mã kiểm thử không được đưa vào bản dựng API/gói chung.

Các gói được biên dịch theo thứ tự phụ thuộc. Lệnh `dev`, `typecheck`, `test` tự biên dịch gói chung trước, nên không cần chạy build riêng từ đầu. Gói chung không nhập mã của app, không dùng API riêng của nền tảng và không gây tác dụng phụ khi nạp.

Sau khi build, chạy API bằng:

```bash
pnpm --filter @companion/api start
```

`pnpm --filter @companion/web preview` chỉ xem trước các file web đã build và không cung cấp proxy API phục vụ phát triển. Dùng `pnpm dev` khi cần chạy và kiểm tra kết nối đầy đủ trên máy. Định tuyến production (Cloudflare Pages cho web, Cloudflare → Caddy → API) nằm ở phần Triển khai production.

Trong lúc `pnpm dev` đang chạy, có thể kiểm tra kết nối bằng:

```bash
curl -i http://localhost:3000/health
curl -i http://localhost:5173/api/health
```

Kiểm tra trang ở chiều rộng máy tính và điện thoại. Để kiểm tra lỗi/phục hồi: dừng `pnpm dev`, chỉ chạy `pnpm --filter @companion/web dev`, tải lại trang, đăng nhập và mở **Hồ sơ** để xác nhận “API không khả dụng”. Ở cửa sổ dòng lệnh khác, chạy `pnpm --filter @companion/api dev`, bấm “Kiểm tra lại” và xác nhận “API đã kết nối”. Gói chung phải được biên dịch từ lần chạy lệnh gốc trước đó.

## Chặn commit bằng Git hook

`pnpm setup:hooks` đặt `core.hooksPath` trỏ tới `scripts/git-hooks`, nơi có hook `pre-commit` dùng chung cho cả dev và agent. Khi commit, hook chạy ESLint trên đúng các file `.ts`, `.tsx`, `.js`, `.mjs` đang staged; nếu còn lỗi lint, kể cả file quá 500 dòng hoặc hàm có độ phức tạp lớn hơn 15, commit bị dừng và log chỉ rõ file, dòng, quy tắc. Không có file TS/JS nào staged thì hook bỏ qua, nên commit tài liệu không bị chậm.

- Hook lint nội dung file trên đĩa lúc commit. Nếu bạn staged một phần file bằng `git add -p`, phần chưa staged vẫn được kiểm tra.
- `git commit --no-verify` bỏ qua hook; chỉ dùng khi thật cần, vì CI ở PR sẵn sàng review vẫn chạy `pnpm lint` trên toàn repo.
- Hook không tự cài khi `pnpm install`; mỗi bản clone chạy `pnpm setup:hooks` một lần. Nếu hook không chạy, kiểm tra `git config core.hooksPath` trả về `scripts/git-hooks` và file `pre-commit` còn quyền thực thi.
- Kiểm thử hook nằm ở `scripts/git-hooks/pre-commit.test.mjs`, chạy cùng `pnpm test` trong repo tạm nên không đụng lịch sử Git thật.

## Kiểm tra PR bằng GitHub Actions

[Workflow kiểm tra PR](.github/workflows/ci.yml) chỉ chạy job khi PR vào `main` hoặc `release-prd` sẵn sàng review: khi mở PR thường, mở lại, chuyển từ nháp sang **Ready for review** hoặc cập nhật commit sau đó. Với PR nháp, job được đánh dấu **Skipped**, không cấp runner và không chạy các bước kiểm tra. Job **Quality checks** chạy trên runner Ubuntu 24.04 do GitHub cung cấp, dùng Node.js từ `.node-version` và pnpm từ `packageManager` trong `package.json`. Runner có sẵn `jq`; bước kiểm tra công cụ xác nhận cả ba công cụ trước khi cài phụ thuộc.

CI cài phụ thuộc bằng `pnpm install --frozen-lockfile`, rồi chạy `pnpm lint`, `pnpm typecheck`, `pnpm test`, `bash infra/scripts/deploy.test.sh`, `pnpm db:migrate`, `pnpm test:integration`, `pnpm build`. PostgreSQL `17.11-bookworm` chạy bằng service container tạm, với thông tin xác thực giả riêng cho CI. Lint bao gồm `pnpm check:agents`. Mỗi lệnh có bước riêng; khi một bước lỗi, job thất bại và các bước kiểm tra tiếp theo không chạy. Job `Rendered UI checks` chạy riêng `pnpm check:ui` sau khi cài Chromium và cache trình duyệt; từ CHAKRA-108 job ở giai đoạn 2, không còn `continue-on-error`, nên lỗi P0 làm job đỏ và `Deploy production` (gọi lại workflow này) không chạy. `scripts/check-ci-gate.test.mjs` chặn việc thêm lại cờ hoặc bỏ ràng buộc deploy khi chạy `pnpm test`. Workflow này không cần secret dự án, không gọi AI thật và không triển khai hệ thống. Workflow `Deploy production` dùng secret deploy, gọi lại workflow này trên đúng commit trước khi SSH và chỉ chạy khi gộp vào `release-prd`.

Tên workflow, job, step, chú thích và thông báo tự viết trong cấu hình CI dùng tiếng Anh theo [quy tắc ngôn ngữ](AGENTS.md). Giữ nguyên log do công cụ sinh ra.

Để xem kết quả, mở PR → **Checks** → **Quality checks**, rồi mở bước lỗi để đọc log. Có thể xem lần chạy trong tab **Actions**, workflow **PR checks**. Để kiểm tra trên máy, dùng phiên bản công cụ ở phần Công cụ cần có, chạy `pnpm install --frozen-lockfile` và đủ bốn lệnh ở phần Kiểm tra. Sửa nguyên nhân rồi push commit mới trên PR sẵn sàng review để CI chạy lại; nếu lỗi tạm thời từ runner hoặc mạng, người có quyền có thể chọn **Re-run failed jobs** trong lần chạy trên GitHub. CI tự phản ứng theo sự kiện PR; agent không cần bấm chạy thủ công.

Workflow chỉ báo kết quả kiểm tra; cấu hình bắt buộc Checks trước khi gộp PR thuộc thiết lập bảo vệ nhánh riêng.

## Hội thoại văn bản với AI giả lập (CHAKRA-15)

Sau khi chạy migration và đăng nhập bằng tài khoản thử, dùng mục **Luyện hội thoại** để tạo buổi, gửi tin nhắn tiếng Anh và nhận phản hồi giả lập. Tải lại trang để mở buổi gần nhất hoặc chọn buổi cũ; khi gửi lỗi, dùng **Thử lại cùng lượt**. Không cần khóa API, không gọi dịch vụ có phí. Supabase Free hiện chưa có backup/PITR; chỉ dùng dữ liệu giả cho tới khi có sao lưu và khôi phục đã kiểm chứng.

Hợp đồng API, cơ chế chống trùng, phục hồi và giới hạn được mô tả trong [hướng dẫn hội thoại văn bản](docs/architecture/TEXT-CONVERSATIONS.md).

## Chủ đề hằng ngày (CHAKRA-35)

Sau khi đăng nhập, **Trang chủ** hiện một chủ đề gợi ý trong ngày (tĩnh, không gọi AI) kèm **Trình độ** lấy từ chủ đề thật. Bấm **Đổi chủ đề** để xem chủ đề khác trong danh sách A1–B1 trước khi bắt đầu; bấm **Bắt đầu buổi nói** để tạo buổi học gắn với chủ đề đang chọn. Màn hình **Luyện tập** và **Lịch sử** hiện chủ đề của từng buổi. Buổi cũ chưa có chủ đề vẫn mở được và hiện “Không có chủ đề”. Người đã có ít nhất một buổi và nghỉ từ 3 ngày (theo ngày UTC) thấy thêm thẻ **Quay lại nhẹ nhàng**: bấm **Bắt đầu 2 phút** để tạo buổi ngắn với chủ đề quen thuộc, hoặc **Bỏ qua hôm nay**. Lựa chọn bỏ qua chỉ lưu trên trình duyệt; thẻ không hiện streak, số ngày nghỉ hay điểm số.

Danh sách chủ đề nằm trong `packages/shared/src/topics.ts` (8 chủ đề, tiêu đề/mô tả tiếng Anh). Chủ đề gợi ý được chọn ổn định theo người dùng và ngày UTC bằng hàm thuần trong gói dùng chung, nên không cần lưu trạng thái và không gọi AI. Buổi học lưu mã chủ đề ở cột `conversations.topic` và tiêu đề tại thời điểm tạo ở `conversations.topic_title` (trong `apps/api/prisma/schema.prisma` và baseline Prisma); hai cột cho phép `NULL` để giữ dữ liệu cũ. Tiêu đề đã lưu giúp lịch sử vẫn đúng khi danh sách chủ đề đổi tên hoặc bỏ chủ đề. Chạy `pnpm db:migrate` sau khi cập nhật.

Backend trả chủ đề gợi ý qua `GET /topics/today`; tạo buổi bằng `POST /conversations` với `{ "topicId": "<mã chủ đề>" }`. Chủ đề được thêm vào chỉ dẫn hệ thống gửi LLM, có cắt độ dài và tính trong ngân sách token đầu vào; không đổi nhà cung cấp AI. Kiểm thử dùng nhà cung cấp giả lập, không gọi dịch vụ có phí. Hợp đồng chi tiết ở [hướng dẫn hội thoại văn bản](docs/architecture/TEXT-CONVERSATIONS.md).

Chủ đề là nội dung luyện tiếng Anh nên không đi qua từ điển i18n; nhãn giao diện (“Chủ đề hôm nay”, “Đổi chủ đề”, “Bắt đầu buổi nói”) có đủ tiếng Việt và tiếng Anh. Trang chủ dùng một cột trên mobile và hai cột từ 1024px (cột chủ đề co giãn, cột **Gần đây** rộng 380px) theo mockup `02_home`/`desktop/01_home` (CHAKRA-91). Gợi ý tăng dần, góp ý cuối buổi và lịch sử/ghi chú/tiến bộ đã có lần lượt từ CHAKRA-36/37/38.

### Dùng Gemini thay bản giả lập (CHAKRA-16)

Mặc định `LLM_PROVIDER=fake`. Để thử Gemini trên máy, đặt `LLM_PROVIDER=gemini` và `GEMINI_API_KEY` trong `.env` (file này không được commit), rồi khởi động lại `pnpm dev`. Model mặc định là `gemini-3.5-flash-lite`. Các model dòng 2.5 (`gemini-2.5-flash`, `gemini-2.5-flash-lite`) chỉ mở cho project đã dùng trước đó và có thể trả 404 với project mới; khi cần đổi, dùng `LLM_MODEL=gemini-3.8-flash` và tăng `LLM_MAX_OUTPUT_TOKENS` nếu câu trả lời bị cụt. Model, giới hạn token, timeout, hạn mức theo ngày, cách tính chi phí và hành vi lỗi nằm trong [ADR-005](docs/decisions/ADR-005-gemini-llm.md). CI và `pnpm test`/`pnpm test:integration` chỉ dùng nhà cung cấp giả lập; gọi Gemini thật cần quyền riêng. Chỉ nhập nội dung luyện tập giả cho đến khi điều khoản dữ liệu gói miễn phí được xác minh.

## Lịch sử, ghi chú và tiến bộ (CHAKRA-38)

Màn hình **Lịch sử** tải buổi theo trang (mặc định 20, nút **Tải thêm buổi cũ** khi còn dữ liệu) và hiện chủ đề, ngày, số lượt, trạng thái kết thúc cùng trạng thái góp ý. Khung **Tiến bộ của bạn** chỉ đếm dữ liệu đã lưu: số buổi đã kết thúc, tổng số lượt, số ngày UTC có luyện tập và lần luyện gần nhất; đây không phải điểm CEFR hay kết luận trình độ. Trang chủ chỉ tải ba buổi gần nhất và vẫn hiện tổng số buổi.

Mở một buổi từ Lịch sử để xem bản chép lời, góp ý và ghi chú học tập. Ghi chú do người dùng tự nhập, tối đa 2000 ký tự, lưu theo chủ sở hữu; bấm **Thêm ghi chú** / **Sửa ghi chú** để lưu và **Xóa ghi chú** để xóa nhưng giữ buổi. Người dùng khác nhận 404 khi đọc hoặc sửa buổi/ghi chú của bạn. Không ghi bản chép lời hay nội dung ghi chú vào log và không lưu âm thanh gốc lâu dài.

Hợp đồng API mới: `GET /conversations?limit=&cursor=` trả `{ items, nextCursor, total }`; `GET /progress` trả bốn con số tiến bộ; `GET /conversations/:sessionId` trả thêm `note`; `PUT`/`DELETE /conversations/:sessionId/note` tạo/sửa/xóa ghi chú. Chi tiết, quy tắc con trỏ và cách kiểm chứng ở [hướng dẫn hội thoại văn bản](docs/architecture/TEXT-CONVERSATIONS.md).

Các mốc luyện tập nhỏ (CHAKRA-122) cũng chỉ tính từ dữ liệu thật: buổi đầu tiên, 5 buổi, 10 buổi, 3 ngày và 7 ngày luyện tập. Lịch sử liệt kê mốc đã đạt kèm câu ghi rõ không phải CEFR hay điểm phát âm; sau khi kết thúc buổi, màn nhận xét chúc một mốc mới đúng một lần trên mỗi trình duyệt. Không có XP, streak, bảng xếp hạng hay endpoint mới.

## Ghi âm và chuyển giọng nói thành chữ (CHAKRA-17)

Trong mục **Luyện hội thoại**, bấm **Nhấn để nói**, cho phép trình duyệt dùng micro, nói tiếng Anh, rồi bấm **Dừng và gửi** (hoặc **Hủy**). Backend chép lời, lưu bản chép lời vào đúng lượt rồi tiếp tục gọi LLM để trả lời bằng văn bản. Khi gửi lỗi mạng, nút **Gửi lại bản ghi** dùng đúng lượt cũ nên không tạo lời gọi trùng.

Mặc định `STT_PROVIDER=fake`: nhận bản chép lời giả lập, không cần micro thật và không gọi dịch vụ có phí. Để thử Gemini, đặt trong `.env`:

```env
STT_PROVIDER=gemini
GEMINI_API_KEY=<khóa thật>
STT_MODEL=gemini-3.5-flash-lite
```

Các model dòng 2.5 chỉ mở cho project đã dùng trước đó; project mới dùng `gemini-3.5-flash-lite` (mặc định, có hỗ trợ audio) hoặc model 3.x khác. Khóa AI Studio mới có thể bắt đầu bằng `AQ.`; đây là auth key hợp lệ, không phải lỗi định dạng. Nếu Gemini trả 429, chờ khoảng một phút rồi thử lại; giao diện giữ bản ghi để gửi lại.

Giới hạn mặc định: **5 MB**, tối đa **120 giây/lượt**, timeout **20 giây**, **40 lượt/người/ngày** và **200 lượt/ngày** toàn hệ thống (UTC). Chỉ nhận `audio/webm`, `audio/ogg`, `audio/mp4` do trình duyệt tạo; backend kiểm tra chữ ký file, MIME và header `X-Audio-Seconds`. Âm thanh chỉ giữ tạm trong lúc xử lý, bị xóa sau khi thành công/lỗi/hủy và được quét dọn khi khởi động; không lưu âm thanh lâu dài, không ghi bản chép lời hay khóa vào log. Web không nhận khóa nhà cung cấp và không gọi trực tiếp dịch vụ AI.

Chi tiết quyết định và giới hạn ở [ADR-006](docs/decisions/ADR-006-gemini-stt.md); hợp đồng API, chống trùng và kiểm chứng ở [hướng dẫn lượt ghi âm](docs/architecture/VOICE-TURNS.md). Đã thử Gemini STT thật trên máy bằng tệp âm thanh mẫu qua Chrome (không phải giọng người dùng). **Chưa kiểm chứng** micro/giọng thật, Safari `audio/mp4` và điện thoại thật qua HTTPS; chỉ dùng nội dung giả cho tới khi điều khoản dữ liệu được xác minh.

## Phát giọng nói cho câu trả lời (CHAKRA-18)

Sau khi AI trả lời, mỗi câu trả lời có thêm nút **Phát** cùng waveform và thời lượng thật đọc từ file âm thanh. Bấm **Phát** để nghe, **Dừng** để tạm dừng và **Phát lại** để nghe lại. Giao diện chỉ tạo giọng nói khi bạn bấm Phát (không tự phát), nên trình duyệt chặn tự phát không làm mất câu trả lời. Trước khi có âm thanh, hàng phát hiện thanh tiến trình đơn giản và không ghi thời lượng giả. Nếu máy chủ chưa tạo được âm thanh, câu trả lời văn bản vẫn hiển thị bình thường và bạn đọc được.

Mặc định `TTS_PROVIDER=fake`: trả một tiếng bíp ngắn (WAV) để kiểm tra loa và luồng phát mà không cần khóa và không gọi dịch vụ có phí. Bạn sẽ **không nghe câu trả lời bằng giọng nói** cho tới khi bật Gemini. Để thử Gemini, đặt trong `.env`:

```env
TTS_PROVIDER=gemini
GEMINI_API_KEY=<khóa thật>
# TTS_MODEL=gemini-3.8-flash-lite-tts
# TTS_VOICE=Kore
```

Model mặc định `gemini-3.8-flash-lite-tts` gọi qua Interactions API; đổi sang `gemini-3.8-flash-tts` nếu cần giọng chất lượng cao hơn. Giới hạn mặc định: tối đa **400 ký tự** mỗi lần đọc, timeout **20 giây**, **40 lượt/người/ngày** và **200 lượt/ngày** toàn hệ thống (UTC, tính cả lần thử lại), giữ file âm thanh đầu ra **24 giờ** rồi tự dọn. Backend không gọi lại STT/LLM và không tạo lượt mới khi tạo giọng nói; nếu kết quả lần trước chưa xác định thì không tự thử lại để tránh tính phí hai lần. Web không nhận khóa nhà cung cấp.

Chi tiết quyết định ở [ADR-007](docs/decisions/ADR-007-gemini-tts.md); hợp đồng API, mã lỗi, trạng thái và cách dọn file ở [hướng dẫn phát giọng nói](docs/architecture/SPEECH.md). Đã kiểm chứng Gemini TTS thật trên máy (WAV 24 kHz dài 9,04 giây cho một câu trả lời 96 ký tự, trình duyệt phát được). **Chưa kiểm chứng** trên điện thoại thật qua HTTPS, nhiều giọng khác nhau và độ trễ.

Khi đổi `TTS_PROVIDER` hoặc khóa, phải **dừng và chạy lại `pnpm dev`**: `.env` chỉ được nạp lúc tiến trình API khởi động, `tsx watch` không theo dõi file này. Dòng log `Cấu hình TTS.` khi khởi động cho biết provider/model/voice đang dùng. Âm thanh đã tạo được giữ 24 giờ, nên các lượt đã nghe trước khi đổi provider vẫn phát lại bản cũ; hãy gửi một lượt mới để thử giọng mới.

## Màn Luyện tập trên mobile (CHAKRA-92)

Màn **Luyện tập** chia ba vùng cố định theo chiều cao màn hình: đầu màn (dòng `Buổi · ngày · trạng thái`, tiêu đề chủ đề thật, chip chọn buổi, nút `+`, tải lại và **Kết thúc**), vùng hội thoại cuộn độc lập, và bảng nhập dính trên tab bar. Nhờ vậy ở 320/390 nút **Nhấn để nói** và ô nhập luôn thấy khi mở màn; cuộn hội thoại không đẩy header hay bảng nhập. Bảng nhập nền trắng bo 28 ở góc trên, gồm nút micro 48, ô nhập 44 kèm bộ đếm `0 / 1000`, nút **Gửi** pill 40 và hai chip 36 **Gợi ý**, **Ghi chú** mở popover nên panel không cao thêm.

Waveform của câu trả lời AI dùng dữ liệu thật: sau khi tải WAV, trình duyệt giải mã để lấy biên độ và thời lượng; khi chưa có thì hiện thanh tiến trình đơn giản, không bịa thời lượng. Ô nhập giới hạn hiển thị **1000 ký tự** (API vẫn nhận tối đa 2000); không đổi hợp đồng API hội thoại, STT/TTS hay giới hạn ký tự phía máy chủ. Bố cục ba cột desktop đã làm ở CHAKRA-95.

## Giao diện và design token (CHAKRA-41)

Giao diện dùng chung token **Warm Paper** trong `apps/web/src/styles/styles.css`: nền giấy ấm, chữ mực, màu mận chỉ cho nút ghi âm, spacing 4–56px và radius 10–28px. Nguồn sự thật của hệ thiết kế là [docs/design/DESIGN.md](docs/design/DESIGN.md), đối chiếu với bộ mockup trong `mockup/`; `pnpm check:design` (chạy trong `pnpm lint`) đối chiếu token `--color-*`/`--font-*` với tài liệu và chặn màu/font literal ngoài `:root`. Giao diện dùng **Inter** cho UI và **Source Serif 4** cho câu trả lời AI/câu ví dụ. Font **tự host** dạng WOFF2 trong `apps/web/public/fonts`, khai báo ở `apps/web/src/styles/fonts.css`; trình duyệt không gọi Google Fonts khi chạy, phù hợp privacy và chuẩn bị cho PWA. Giấy phép SIL Open Font License nằm ở `apps/web/public/fonts/OFL.txt`.

Mã nguồn web được chia theo vai trò: `app/` (App, điều hướng), `screens/` (năm màn hình và panel hội thoại), `components/` (header, rail desktop, bottom nav, ngôn ngữ, thẻ chủ đề, icon), `hooks/` (phiên, sức khỏe API, danh sách buổi, chủ đề hôm nay, bố cục desktop), `lib/` (gọi API, ghi âm, định dạng), `i18n/` (từ điển và provider), `pwa/` (đăng ký service worker, cập nhật bản mới), `styles/` (token và font). Kiểm thử nằm cạnh file tương ứng.

**Ngôn ngữ UI:** mặc định tiếng Việt và có thể chuyển sang tiếng Anh cho toàn bộ nhãn, hướng dẫn và thông báo; nội dung luyện tập/hội thoại tiếng Anh giữ nguyên theo thiết kế bài học.

**Điều hướng:** app shell có header 56px và bottom navigation 68px trên mobile, rail trái 240px từ 1024px với bốn mục **Trang chủ / Luyện nói / Lịch sử / Hồ sơ** (CHAKRA-90). Điều hướng bằng state React (`Screen` trong `apps/web/src/app/navigation.ts`), không thêm thư viện router; app đồng bộ `Screen` với History API để mỗi màn hình có đường dẫn cố định `/`, `/practice`, `/history`, `/profile` (CHAKRA-111). Mở trực tiếp, tải lại trang và back/forward giữ đúng màn hình; URL lạ quay về Trang chủ; đường dẫn chỉ có tên màn hình, không chứa token, username hay mã buổi luyện. Người chưa đăng nhập thấy màn đăng nhập, và sau khi đăng nhập vào đúng màn hình đã mở. Phiên đăng nhập do `useSession` giữ và dùng chung giữa các màn hình. Trạng thái kết nối API nằm trong **Hồ sơ** để không chiếm màn hình học.

Bảng dưới là đối chiếu cuối của redesign Warm Paper (CHAKRA-90–CHAKRA-95, chốt ở CHAKRA-97). Cột bằng chứng ghi kết quả `pnpm check:ui` hoặc ghi chú kiểm tra tay; ảnh chụp chỉ dùng trong phiên làm việc, không commit.

| Màn hình / trạng thái | Mockup | File mã | Bằng chứng |
| --- | --- | --- | --- |
| Đăng nhập | `mockup/mobile/screens/01_login` | `apps/web/src/screens/LoginScreen.tsx`, `apps/web/src/components/AppHeader.tsx` | `check:ui` 320/390/1280; Tab + focus ring; i18n Anh |
| Trang chủ, chủ đề hôm nay và buổi gần đây | `mockup/mobile/screens/02_home`, `mockup/desktop/screens/01_home` | `HomeScreen.tsx`, `TodayTopicCard.tsx`, `SessionTopic.tsx` | `check:ui` mặc định/rỗng/lỗi; zoom 200%; i18n Anh |
| Luyện tập mobile: hội thoại, waveform, bảng nhập dính đáy | `mockup/mobile/screens/03_practice`, `03b_practice_en` | `PracticeScreen.tsx`, `ConversationPanel.tsx`, `PracticeHeader/Body/Dock`, `VoiceRecorder`, `AudioWaveform` | `check:ui` mặc định/lượt gửi lỗi/ngoại tuyến; Tab tới ô nhập và nút gửi; aria-label |
| Luyện tập desktop ba cột | `mockup/desktop/screens/02_practice` | `PracticeScreen.tsx`, `PracticeSessions.tsx`, `PracticeSide.tsx` | `check:ui` 1280; Tab qua rail → nội dung → composer; zoom 200% |
| Lịch sử và số liệu tiến bộ | `mockup/mobile/screens/04_history`, `mockup/desktop/screens/03_history` | `HistoryScreen.tsx`, `HistoryProgress.tsx` | `check:ui` mặc định/rỗng/lỗi; zoom 200%; i18n Anh |
| Hồ sơ, kết nối và quyền riêng tư | `mockup/mobile/screens/05_profile` | `ProfileScreen.tsx`, `useApiHealth.ts` | `check:ui` mặc định; Tab + focus ring; i18n Anh |
| Nhận xét sẵn sàng / đang tạo | `mockup/mobile/states/05_feedback_ready`, `06_feedback_pending_failed_unclear` | `PracticeFeedback.tsx`, `useSpeechPlayback.ts` | `check:ui` feedback-ready/feedback-pending; reduced motion giữ chữ trạng thái |
| Gửi lượt thất bại | `mockup/mobile/states/02_send_failed` | `ConversationTranscript.tsx`, `PracticeDock.tsx` | `check:ui` turn-failed; nút chuẩn bị thử lại có trong thứ tự Tab |
| Ngoại tuyến | `mockup/mobile/states/01_offline` | `PracticeStates.tsx`, `AppNotices.tsx`, `useOnlineStatus.ts` | `check:ui` offline; băng có `aria-live`, ô nhập bị khóa |
| Rỗng, lỗi tải, băng cập nhật PWA | `mockup/mobile/states/07_update_banner_loading_empty_error` | `HomeScreen.tsx`, `HistoryScreen.tsx`, `AppNotices.tsx` | `check:ui` empty/error; băng cập nhật kiểm tra tay |
| Đang tải bản ghi, mic bị chặn | `mockup/mobile/states/03_uploading`, `04_mic_denied` | `VoiceRecorder.tsx`, `PracticeDock.tsx` | `check:ui` uploading/mic-denied; nhãn chữ trạng thái, ô gõ và nút gửi dùng được bằng bàn phím khi mic bị chặn |

Trang chủ và Lịch sử chỉ hiển thị buổi luyện thật từ API; khi chưa có dữ liệu thì dùng trạng thái rỗng. Không hiển thị streak, mục tiêu 15 phút, điểm phát âm, CEFR, B1 target hay thống kê tuần khi chưa có dữ liệu/chức năng.

Giao diện co giãn từ 320px tới desktop, giữ vùng chạm tối thiểu 44px, focus bàn phím rõ và tôn trọng `prefers-reduced-motion`. Ảnh kiểm tra giao diện được lưu trong phiên làm việc, không commit dữ liệu người dùng.

## Song ngữ Anh–Việt (CHAKRA-43)

Giao diện web hỗ trợ **tiếng Việt** và **tiếng Anh**; mặc định là tiếng Việt. Nút chuyển ngôn ngữ nằm ở header/rail của app shell và màn hình đăng nhập. Lựa chọn được lưu trong `localStorage` với khóa `chakra.language`; khi chưa có hoặc giá trị không hợp lệ, ứng dụng dùng `vi`.

- Từ điển nằm ở `apps/web/src/i18n/dictionary.ts`. Mỗi khóa phải có đủ bản `vi` và `en`; TypeScript báo lỗi nếu thiếu bản tiếng Anh.
- Dùng `const { t, formatDate } = useI18n()` trong component. `t('key', { name: 'An' })` thay tham số dạng `{name}`; `formatDate(value)` định dạng ngày giờ theo `vi-VN` hoặc `en-US`.
- Không đưa nội dung hội thoại/bài luyện tiếng Anh vào từ điển; các câu đó giữ nguyên và được đánh dấu `lang="en"` để trình đọc màn hình phát âm đúng.
- Thêm chuỗi mới: bổ sung khóa vào cả `vi` và `en`, sau đó dùng `t()` thay vì viết chuỗi trực tiếp trong JSX. Thông báo lỗi cũng dùng khóa để đổi ngôn ngữ ngay mà không cần tải lại.

Kiểm thử i18n nằm ở `apps/web/src/i18n/i18n.test.tsx`, gồm mặc định tiếng Việt, chuyển ngôn ngữ, ghi nhớ lựa chọn, định dạng ngày và thông báo lỗi tiếng Anh.

## PWA cài được trên điện thoại (CHAKRA-39)

Bản production có manifest, biểu tượng và service worker nên có thể **Thêm vào Màn hình chính** trên Chrome (Android) và Safari (iOS). Khi ngoại tuyến, ứng dụng mở khung giao diện từ cache và hiện băng thông báo; nút gửi/ghi âm bị khóa. AI, ghi âm và dữ liệu học tập vẫn cần mạng; service worker không cache `/api`, cookie, bản chép lời hay âm thanh. Bản mới được tải sẵn nhưng chỉ kích hoạt khi người dùng bấm **Tải lại**. Hướng dẫn cài, kiểm tra và giới hạn ở [runbook PWA](docs/runbooks/pwa-install.md).

## Nhắc học qua email (CHAKRA-134)

Nhắc học mặc định **tắt**. Chủ hệ thống gán email bằng `pnpm account:email`, sau đó người học tự bật trong **Hồ sơ** và chọn giờ nhận 08:00–20:00. Mỗi người nhận tối đa một email trong ngày địa phương, chỉ khi ngày đó chưa có buổi luyện; giờ yên tĩnh 21:00–08:00 và không gửi bù khi lỡ giờ. Email dùng câu chung, không chứa bản chép lời, ghi chú, chủ đề hay tiến bộ. Link hủy trong email dùng được khi không đăng nhập; nút hủy một-chạm hỗ trợ `List-Unsubscribe` và chỉ tắt đúng tài khoản.

`GET/PATCH /reminders` trả `{ enabled, hour, timezone, email }` cho người đang đăng nhập; bật khi thiếu email trả 409 `email_missing`. Bộ gửi nằm ở `apps/api/src/reminders/`, chạy cron VPS mỗi 15 phút và dùng bảng `reminder_deliveries` để chống gửi trùng. Lỗi nhà cung cấp được ghi `failed` và không tự thử lại, nên có thể mất một lần nhắc nhưng không gửi hai lần.

Phát triển dùng `EMAIL_PROVIDER=fake`, không gọi mạng. Production cần tài khoản Resend, xác thực tên miền con `notify.fanfong.cloud` (SPF/DKIM/DMARC), `RESEND_API_KEY` trong tệp cấu hình production và cron; các bước, giới hạn và cách kiểm tra ở [runbook email](docs/runbooks/email-reminders.md) và [ADR-012](docs/decisions/ADR-012-email-reminders.md). Chưa cấu hình Resend thì chưa gửi thật.

## Triển khai production (CHAKRA-12, CHAKRA-25, CHAKRA-59)

> **Định hướng đã duyệt (CHAKRA-59):** đã chuyển sang Cloudflare Pages + Supabase + Prisma theo [ADR-009](docs/decisions/ADR-009-cloudflare-supabase-prisma.md). Giai đoạn 1–3 đã deploy production ngày 07/11/2026: web tĩnh ở **https://app.fanfong.cloud**, API **https://api.fanfong.cloud** dùng Prisma và Supabase, Caddy trên VPS chỉ còn reverse proxy API.

Khi build web cho origin khác API (Cloudflare Pages), đặt `VITE_API_BASE_URL=https://api.<domain>/api`; API đã bật CORS cho đúng `APP_ORIGIN`. Để trống thì web gọi `/api` cùng origin như hiện tại. Quy trình chuyển web sang Pages và rollback ở [runbook Cloudflare Pages](docs/runbooks/cloudflare-pages-cutover.md).

Một VPS chạy Docker Compose: Caddy (reverse proxy API), API Fastify; web tĩnh do Cloudflare Pages phục vụ, dữ liệu ở Supabase managed. Container PostgreSQL nội bộ vẫn chạy tạm để rollback cho tới khi bỏ service `postgres`. Chỉ Caddy mở cổng 80/443; API chỉ nằm trong mạng Docker nội bộ và kết nối Supabase bằng TLS. `main` là nhánh phát triển; `release-prd` là nhánh production. GitHub Actions xác minh commit đến từ PR đã gộp, SSH vào VPS để build ảnh API/Caddy tại chỗ, đồng thời build và deploy web lên Cloudflare Pages; nếu deploy VPS lỗi, script tự quay lại ảnh/compose trước. Ảnh production không đi qua registry ngoài. Chi tiết quyết định ở [ADR-008](docs/decisions/ADR-008-automatic-production-deploy.md) và [ADR-009](docs/decisions/ADR-009-cloudflare-supabase-prisma.md); phần còn lại của mô hình VPS ở [ADR-004](docs/decisions/ADR-004-vps-deployment.md).

Thư mục production là một git checkout đầy đủ, mặc định tại `/opt/chakra`. Có thể dùng vị trí khác bằng biến repository `DEPLOY_PATH`, ví dụ `/home/phongpv/chakra`; workflow và script đều nhận đường dẫn tuyệt đối. Các tệp `.env`, `monitor.env`, `.image-tag`, `.deployed-compose.yaml` và `.deploy.lock` không được commit.

**Chuẩn bị một lần (làm bằng tay, không đưa bí mật vào Git hay chat):**

Cấu hình production hiện tại đã hoàn tất; giữ mục này để dựng lại VPS hoặc chuyển sang máy chủ khác. Khi dựng lại, kiểm tra script trong `release-prd` có hỗ trợ `--expect` trước khi chạy (lệnh kiểm tra ở bước 5).

Các lệnh dưới dùng mặc định user `deploy` và `/opt/chakra`. Nếu dùng user/đường dẫn khác (ví dụ `phongpv` và `/home/phongpv/chakra`), thay user trong lệnh và đặt `DEPLOY_USER`, `DEPLOY_PATH` tương ứng.

1. Trỏ bản ghi DNS `A` của `API_DOMAIN` về IP VPS (proxied qua Cloudflare). Cài Docker Engine + Docker Compose v2.20 trở lên, `git`, `curl` và `flock`. Bật tường lửa cho 22 (SSH) và 443 (Cloudflare); chỉ cần mở 80 nếu muốn chuyển hướng HTTP. VPS 2 GB RAM có thể cần thêm swap và đủ đĩa cho build.
2. Tạo nhánh `release-prd` trên GitHub từ `main`. Nếu tạo từ đúng commit mới nhất của `main`, hãy thêm một commit vào `main` sau đó để PR đầu tiên có nội dung; lần chạy đầu tiên khi vừa tạo nhánh có thể đỏ ở job `Verify release source` vì chưa có PR.
3. Trên VPS, tạo user deploy riêng, cho vào nhóm `docker` (thành viên nhóm `docker` có quyền tương đương root, nên chỉ dùng user này để deploy). Nếu dùng user hiện có như `phongpv`, bỏ qua bước tạo và đặt `DEPLOY_USER` tương ứng:

   ```bash
   sudo adduser --disabled-password --gecos "" deploy
   sudo usermod -aG docker deploy
   sudo install -d -m 700 -o deploy -g deploy /home/deploy/.ssh
   ```

4. Cấp cho VPS quyền **đọc** repo để `git fetch`. Tạo deploy key chỉ đọc cho user `deploy`, thêm public key vào **Settings → Deploy keys** của repo (không bật write), rồi cấu hình SSH:

   ```bash
   sudo -u deploy -H ssh-keygen -t ed25519 -f /home/deploy/.ssh/github_read -C chakra-vps-read -N ''
   sudo -u deploy -H cat /home/deploy/.ssh/github_read.pub
   sudo -u deploy -H sh -c 'ssh-keyscan github.com > "$HOME/.ssh/known_hosts"'
   sudo -u deploy -H sh -c 'cat >> "$HOME/.ssh/config"' <<'EOF'
   Host github.com
     IdentityFile ~/.ssh/github_read
     IdentitiesOnly yes
   EOF
   ```

   Đối chiếu fingerprint `github.com` với giá trị GitHub công bố trước khi dùng `ssh-keyscan`.

5. Chọn đường dẫn production và lấy mã nguồn. Mặc định là `/opt/chakra`; nếu dùng clone hiện tại, dùng `/home/phongpv/chakra` và đặt biến `DEPLOY_PATH` tương ứng.

   Cài mới tại đường dẫn mặc định:

   ```bash
   sudo install -d -m 755 -o deploy -g deploy /opt/chakra
   sudo -u deploy -H git clone --branch release-prd \
     git@github.com:phanphongspvp/chakra.git /opt/chakra
   ```

   Hoặc cập nhật clone hiện có (phải chứa commit mới của CHAKRA-25):

   ```bash
   cd /home/phongpv/chakra
   git fetch origin
   git switch release-prd
   git pull --ff-only
   ```

   Kiểm tra bản mới trước khi tiếp tục:

   ```bash
   DEPLOY_PATH=/opt/chakra   # hoặc /home/phongpv/chakra
   test -f "$DEPLOY_PATH/compose.prod.yaml"
   grep -n -- "--expect" "$DEPLOY_PATH/infra/scripts/deploy.sh"
   ```

6. Tạo tệp cấu hình production tại `$DEPLOY_PATH/.env` bằng editor (không đưa mật khẩu vào lịch sử lệnh):

   ```bash
   sudo -u deploy -H install -m 600 /dev/null "$DEPLOY_PATH/.env"
   sudo -u deploy -H vi "$DEPLOY_PATH/.env"
   ```

   Nội dung:

   ```env
   DOMAIN=app.example.com
   API_DOMAIN=api.example.com
   POSTGRES_PASSWORD=<chuỗi ngẫu nhiên dài, tạo bằng openssl rand -hex 24>
   GEMINI_API_KEY=<khóa Gemini thật, không commit và không gửi qua chat>
   # Supabase (production hiện tại; bỏ trống để dùng PostgreSQL nội bộ trên VPS):
   # DATABASE_URL=<chuỗi session pooler cho API>
   # DIRECT_URL=<chuỗi session pooler cho migration>
   ```

   Production dùng chứng chỉ Cloudflare Origin CA cho `API_DOMAIN` tại `infra/caddy/origin/api.pem` và `api.key` (chmod 600, không commit); compose mount thư mục này vào Caddy read-only. `API_DOMAIN` bắt buộc khi deploy.

   `compose.prod.yaml` đọc `DATABASE_URL`/`DIRECT_URL` từ môi trường. Đặt hai biến này thì `api` và `migrate` dùng Supabase; bỏ trống thì dùng PostgreSQL nội bộ để rollback.

   `APP_ORIGIN` được Compose tự đặt thành `https://${DOMAIN}`; không khai báo lại. Hiện `DOMAIN` chỉ còn dùng cho `APP_ORIGIN` (CORS); compose vẫn truyền nó sang container Caddy để ảnh cũ trước giai đoạn 3c rollback được.

   `compose.prod.yaml` tự đặt `LLM_PROVIDER`, `STT_PROVIDER`, `TTS_PROVIDER` = `gemini` và truyền `GEMINI_API_KEY` vào container `api`. Thiếu khóa thì Compose dừng trước khi thay container, thay vì âm thầm dùng provider giả. Model mặc định production là `gemini-3.5-flash-lite` cho LLM/STT (model dòng 2.5 chỉ mở cho project đã dùng trước đó), `gemini-3.8-flash-lite-tts` và giọng `Kore` cho TTS; `LLM_MAX_OUTPUT_TOKENS` mặc định 1000. Có thể đổi bằng `LLM_MODEL`, `STT_MODEL`, `TTS_MODEL`, `TTS_VOICE` trong `.env`. **Nếu `.env` đã đặt `LLM_MODEL` hoặc `STT_MODEL` cho dòng 2.5, đổi sang `gemini-3.5-flash-lite` hoặc xóa dòng đó**; giá trị trong `.env` thắng mặc định trong Compose. Khóa AI Studio mới có thể bắt đầu bằng `AQ.`; đây là auth key hợp lệ.

   Trước khi deploy, xác nhận điều khoản dữ liệu của Google cho gói đang dùng. Bật Gemini trên PRD sẽ gửi âm thanh/văn bản thật tới Google; nếu chưa xác minh, chỉ dùng tài khoản/dữ liệu giả.

7. Tạo khóa SSH riêng cho GitHub Actions trên máy tin cậy, không dùng khóa cá nhân:

   ```bash
   ssh-keygen -t ed25519 -f chakra-deploy -C chakra-deploy -N ''
   ```

   Chép `chakra-deploy.pub` lên VPS rồi cài làm khóa công khai cho user deploy (thay `deploy` bằng user bạn chọn):

   ```bash
   sudo install -o deploy -g deploy -m 600 chakra-deploy.pub /home/deploy/.ssh/authorized_keys
   ```

8. Ghim host key của VPS, đối chiếu fingerprint với VPS trước khi dùng, rồi thêm secret và biến đường dẫn:

   ```bash
   ssh-keyscan -t ed25519 <host> > known_hosts
   gh secret set DEPLOY_HOST --repo phanphongspvp/chakra --body '<host>'
   gh secret set DEPLOY_USER --repo phanphongspvp/chakra --body 'deploy'   # hoặc 'phongpv'
   gh secret set DEPLOY_SSH_KEY --repo phanphongspvp/chakra < chakra-deploy
   gh secret set DEPLOY_KNOWN_HOSTS --repo phanphongspvp/chakra < known_hosts
   gh variable set DEPLOY_PATH --repo phanphongspvp/chakra --body '/opt/chakra'  # hoặc /home/phongpv/chakra
   ```

9. Bảo vệ nguồn phát hành: repo hiện là private trên GitHub Free nên không bật được branch protection/ruleset. Workflow chỉ deploy commit đến từ PR đã gộp từ `main` vào `release-prd` và chặn `workflow_dispatch` sai nhánh/sai commit; push trực tiếp vẫn ghi được lên nhánh nhưng không deploy. Workflow deploy còn chạy lại `Quality checks` trên đúng commit trước khi SSH, nên merge một PR lỗi CI vẫn không thể deploy. Nếu nâng GitHub Pro, bật thêm bảo vệ nhánh với required check `Quality checks`.

**Quyết định đã chấp nhận cho MVP (31/10/2026):**

- Dùng **guard + quality** thay branch protection vì GitHub Free không hỗ trợ; push trực tiếp vào `release-prd` vẫn có thể ghi lên nhánh nhưng không được deploy.
- Dùng user **`phongpv`** (có `sudo`, thuộc nhóm `docker`) thay user `deploy` riêng. Đây là đánh đổi có chủ ý cho MVP; tạo user riêng là cải tiến sau.
- Chưa giới hạn `from=` theo dải IP GitHub Actions trong `authorized_keys`.

**Luân chuyển và thu hồi khóa CI:**

1. Tạo khóa mới trên máy tin cậy:

   ```bash
   ssh-keygen -t ed25519 -f chakra-deploy-new -C chakra-deploy-new -N ''
   ```

2. Cài public key mới cho user deploy trên VPS (thêm vào `authorized_keys`).
3. Cập nhật `DEPLOY_SSH_KEY` trên GitHub bằng private key mới.
4. Chạy thử workflow hoặc SSH bằng khóa mới trước khi gỡ khóa cũ.
5. Gỡ public key cũ khỏi `authorized_keys`, xóa private key cũ ở mọi nơi, rồi kiểm tra log workflow không lộ khóa.

Khi nghi ngờ lộ khóa: gỡ public key khỏi `authorized_keys` ngay, cập nhật secret mới, kiểm tra log/phiên SSH bất thường. Không commit private key hoặc đưa vào chat.

**Phát hành:** mở PR từ `main` sang `release-prd`, chờ `Quality checks` đạt rồi gộp. Workflow `Deploy production` xác minh nguồn, chạy lại `Quality checks` trên đúng commit, SSH vào VPS và chạy `infra/scripts/deploy.sh --expect <commit>`; VPS fetch, kiểm tra đúng commit, build, cập nhật container và tự rollback nếu lỗi. Workflow chỉ xanh khi health check trên VPS đạt. Theo dõi bằng `gh run list --repo phanphongspvp/chakra --workflow deploy-production.yml` và xem log của job.

**Kiểm tra và quay lại thủ công trên VPS** (đăng nhập bằng user đã cấu hình, ví dụ `deploy`):

```bash
sudo -iu deploy                    # hoặc user trong DEPLOY_USER
DEPLOY_PATH=/opt/chakra            # hoặc /home/phongpv/chakra
cd "$DEPLOY_PATH"
./infra/scripts/deploy.sh
./infra/scripts/deploy.sh --rollback sha-xxxxxxxxxxxx
IMAGE_TAG="$(cat .image-tag)" docker compose --env-file .env -f compose.prod.yaml ps
cat .image-tag
curl -fsS https://<API_DOMAIN>/api/health
curl -s -o /dev/null -w '%{http_code}\n' https://<API_DOMAIN>/api/auth/me   # phải là 401
# Kiểm tra provider thật mà không in khóa:
IMAGE_TAG="$(cat .image-tag)" docker compose --env-file .env -f compose.prod.yaml exec -T api sh -c \
  'echo "LLM=$LLM_PROVIDER STT=$STT_PROVIDER TTS=$TTS_PROVIDER"; [ -n "$GEMINI_API_KEY" ] && echo "GEMINI_API_KEY=set"'
IMAGE_TAG="$(cat .image-tag)" docker compose --env-file .env -f compose.prod.yaml logs api | grep 'Cấu hình TTS'
```

Kết quả mong đợi: ba provider là `gemini`, `GEMINI_API_KEY=set`, và log TTS có `"provider":"gemini"`. Sau đó gửi một lượt mới: bản chép lời phải khớp nội dung đã nói và bấm **Phát** phải nghe câu trả lời bằng giọng nói. Nếu log vẫn là `"provider":"fake"`, container chưa được tạo lại hoặc `.env` thiếu khóa; chạy `IMAGE_TAG="$(cat .image-tag)" docker compose --env-file .env -f compose.prod.yaml up -d --wait` rồi kiểm tra lại.

Script từ chối chạy khi đang không ở nhánh `release-prd`, khi có thay đổi tracked chưa commit, hoặc khi một lần deploy khác đang giữ khóa. Workflow truyền `--expect <sha>` để script chỉ deploy đúng commit đã xác minh; nếu `release-prd` đã di chuyển, script dừng trước khi build. Script không tự `reset`, `clean`, không chạy `docker compose down -v` và không xóa volume PostgreSQL/Caddy. Migration chỉ đi tiến; quay lại ảnh cũ không hoàn tác migration, nên migration mới phải tương thích ngược với bản trước một lần phát hành.

**Lần deploy đầu tiên:** chưa có ảnh local cũ nên chưa có rollback tự động; các lần deploy sau dùng `.image-tag` và `.deployed-compose.yaml` để quay lại.

**Cấp tài khoản đầu tiên** (mật khẩu 15–128 ký tự, đọc ẩn rồi qua stdin như mục Đăng nhập riêng):

```bash
cd "$DEPLOY_PATH"
read -rs chakra_password
printf '%s' "$chakra_password" | IMAGE_TAG="$(cat .image-tag)" docker compose --env-file .env -f compose.prod.yaml run --rm -T migrate node dist/auth/account-cli.js create learner_a
unset chakra_password
```

Vô hiệu hóa: thay `create ...` bằng `disable learner_a` (bỏ phần `printf`).

**Giám sát và cảnh báo:**

- Bên ngoài: tạo monitor HTTPS trên UptimeRobot cho `https://<API_DOMAIN>/api/health` (chu kỳ 5 phút) và gắn thông báo Telegram. Dùng GET; HEAD trả 401 do hook xác thực nên không dùng HEAD để kiểm tra.
- Trên VPS: tạo bot qua BotFather, tạo `$DEPLOY_PATH/monitor.env` (`chmod 600`) gồm `TELEGRAM_BOT_TOKEN=...` và `TELEGRAM_CHAT_ID=...`, rồi thêm cron cho user deploy: `*/5 * * * * /opt/chakra/infra/scripts/monitor.sh` (đổi đường dẫn nếu dùng `DEPLOY_PATH` khác). Script báo khi ổ đĩa đầy từ 85% hoặc một container không chạy/không khỏe; tin nhắn không chứa bí mật hay dữ liệu người dùng. Nếu sự cố kéo dài, tin nhắn lặp lại mỗi 5 phút.
- Log container xoay vòng (3 file × 10 MB mỗi dịch vụ). API đã che cookie/header xác thực; không ghi mật khẩu, token.

**Giới hạn:** một VPS là điểm lỗi duy nhất; build ảnh production ngay trên VPS 2 GB có thể chậm hoặc thiếu RAM, cần theo dõi và có thể thêm swap/ổ đĩa. Ảnh cũ tích lũy trên VPS; chỉ dọn khi còn giữ được bản rollback mong muốn. Supabase đang ở gói Free: không có scheduled backup/PITR và chưa diễn tập khôi phục; rủi ro mất dữ liệu đã được chấp nhận cho mục đích cá nhân. Trước khi mở cho người dùng khác cần nâng gói hoặc thêm `pg_dump` định kỳ và thử khôi phục; PostgreSQL nội bộ vẫn giữ để quay lại và chưa diễn tập rollback. Triển khai tự động phụ thuộc kết nối GitHub Actions → VPS và quyền đọc repo của VPS; khi một trong hai hỏng, dùng script trên VPS hoặc sửa quyền rồi chạy lại. API sau Caddy dùng `TRUST_PROXY=172.29.0.0/24` (mạng Docker cố định trong Compose). Caddy chỉ tin dải IP Cloudflare và ghi lại `X-Forwarded-For` bằng IP thật lấy từ `CF-Connecting-IP`, nên giới hạn đăng nhập tính theo IP người dùng; không đặt biến này cho môi trường không có proxy tin cậy.

## Cấu trúc repo

```text
apps/
  api/prisma/       # Schema và migration Prisma
  api/src/          # Fastify, đăng nhập, hội thoại, STT (stt/), TTS (tts/) và kiểm thử
  web/public/       # Manifest, service worker, biểu tượng PWA và font tự host
  web/src/          # Giao diện, ghi âm, gọi API, i18n và kiểm thử
packages/
  shared/src/       # Schema/kiểu dùng chung: health, đăng nhập, hội thoại, chủ đề, gợi ý
infra/              # Compose, Dockerfile, Caddyfile và script deploy/monitor
scripts/            # Kiểm tra agent/design/UI, hook lint và Git hook
docs/
  architecture/     # Ranh giới kiến trúc và các giai đoạn triển khai
  decisions/        # ADR đã ghi nhận; ADR-009/010 mô tả hướng hiện tại
  issues/           # Tài liệu M1 lịch sử; issue hiện tại nằm trên GitHub
  product/          # Thiết kế sản phẩm đã duyệt
  runbooks/         # Chuyển Supabase/Cloudflare Pages, cài PWA
```

Hai app nhập `@companion/shared` qua tham chiếu `workspace:*`. Web và API không được nhập mã của nhau. Gói chung chỉ phụ thuộc Zod khi chạy và chứa schema/kiểu cho health, đăng nhập, hội thoại, chủ đề và gợi ý. Vite/React phục vụ web, Fastify phục vụ HTTP, Vitest chạy kiểm thử và pnpm điều phối các gói; không cần thêm công cụ điều phối tác vụ.

## Xử lý sự cố

- **Không có pnpm hoặc lỗi phiên bản:** kiểm tra `node --version`, `pnpm --version` và đối chiếu phần công cụ cần có. Dùng Corepack để kích hoạt phiên bản pnpm được chỉ định nếu có.
- **Cài đặt thất bại:** kiểm tra truy cập kho npm và phân giải tên miền DNS. Dùng `pnpm install --frozen-lockfile` để cài đúng phiên bản trong lockfile; không xóa lockfile để xử lý lỗi mạng.
- **Cổng đang được dùng:** dừng tiến trình chiếm cổng hoặc sửa `API_PORT` / `WEB_PORT` trong `.env` gốc. Vite báo lỗi thay vì tự đổi cổng; API ghi lỗi khởi động ra nhật ký.
- **API không khả dụng:** xem nhật ký API và chạy hai lệnh curl ở trên. Khởi động lại sau khi đổi cổng. Trang không tự thử lại; mở **Hồ sơ** và bấm “Kiểm tra lại”.
- **Không tìm thấy gói chung khi chạy riêng một app:** chạy `pnpm --filter @companion/shared build`, hoặc dùng các lệnh ở thư mục gốc để tự chuẩn bị gói này.
- **Không push hoặc tạo được PR:** kiểm tra `git remote -v`, quyền với repo và `gh auth status`; commit phải nằm trên nhánh có upstream.

## Quy trình agent trong repo

Đọc [hướng dẫn chọn issue](docs/issues/README.md); công việc được chọn theo yêu cầu người dùng và theo dõi trực tiếp trên GitHub. Tám skill ở `.agents/skills/` hỗ trợ định hình issue, triển khai (đối chiếu quyết định đã gộp), sửa lỗi, gỡ lỗi có hệ thống, kiểm chứng bảo mật/UI, bàn giao GitHub và xử lý feedback review, [review bằng OCR](.agents/skills/chakra-code-review/SKILL.md) và [viết/sửa skill](.agents/skills/chakra-writing-skills/SKILL.md); mở phiên Codex mới tại repo để nhận diện skill. Ví dụ: “Làm công việc đang được chọn và đã duyệt, đến bước tạo PR nháp”. Yêu cầu này cho phép commit/push/PR nháp trong phạm vi; yêu cầu chỉ triển khai không cho phép commit/push/PR.

Cần Git, Codex và GitHub CLI (`gh`, đăng nhập bằng `gh auth login`) khi làm việc với GitHub. Lệnh `pnpm check:agents` cần thêm `jq` để đọc tên script theo quy ước repo; trên Ubuntu có thể cài `sudo apt install gh jq`. Không gửi token hoặc cấu hình cá nhân vào repo. Công cụ review của phiên được dùng lại, không bắt buộc cài hệ thống mới. Xem [GitHub #1](https://github.com/phanphongspvp/chakra/issues/1) để biết phạm vi và bằng chứng, [mẫu PR](.github/pull_request_template.md) để bàn giao.

Claude Code, OpenCode và Antigravity dùng chung quy tắc và skill. Lint sau mỗi lần agent sửa file nằm ở `scripts/agent-hooks/lint-file.sh`; Claude gọi qua `.claude/hooks/lint-file.sh`, OpenCode 2.x gọi qua `.opencode/plugins/chakra-lint.js`, Antigravity gọi qua `.agents/hooks/lint-file.sh` (khai báo trong `.agents/hooks.json`; lỗi lint được đưa vào lần gọi model kế tiếp). Cả ba bật `cc-safety-net` để chặn lệnh phá hủy dữ liệu; OpenCode cần khởi động lại sau khi đổi plugin, Antigravity cần mở phiên mới sau khi đổi hook. Khi thêm quyền `ask`/`deny` hoặc quy tắc trong `.claude/`, cập nhật `opencode.json` và `.agents/rules/` tương ứng; Antigravity đọc trực tiếp quyền từ `.claude/settings.json` qua `.agents/hooks/guard-tool.mjs`. MCP Playwright của Antigravity nằm trong plugin `.agents/plugins/chakra-playwright/`. `pnpm check:agents` báo chỗ lệch và thiếu hướng dẫn bắt buộc trong skill. Hook `Stop` nhắc cập nhật issue hiện chỉ có ở Claude (hook của Antigravity chưa hỗ trợ loại `prompt`).

Không tạo bản issue, báo cáo công việc hoặc bản nháp PR bằng Markdown cục bộ. Theo [AGENTS.md](AGENTS.md), bắt buộc cập nhật kết quả lên issue ở bước cuối; trong lúc làm chỉ cập nhật GitHub khi người dùng yêu cầu.

```bash
pnpm check:agents
```

## Phạm vi và review

Repo đã hoàn thành **MVP theo blueprint 4.1–4.4** (mốc M1–M3) và đang chạy production. Các issue MVP đã đóng; kế hoạch redesign Warm Paper đang theo dõi ở [CHAKRA-88](https://github.com/phanphongspvp/chakra/issues/88). Các phần đã có: đăng nhập riêng và dữ liệu tách theo người dùng, hội thoại văn bản/STT/TTS, chủ đề và gợi ý, kết thúc buổi và góp ý, lịch sử/ghi chú/tiến bộ, PWA, CI và deploy tự động từ `release-prd`.

**Chưa kiểm chứng hoặc còn giới hạn:**

- STT/TTS/PWA mới kiểm chứng trên máy tính và trình duyệt mô phỏng điện thoại; chưa thử micro/giọng thật, Safari `audio/mp4` hoặc cài trên điện thoại thật.
- Nhắc học qua email đã có mã và kiểm thử; chưa cấu hình Resend/DNS, chưa gửi email thật và chưa kiểm chứng vào inbox, DKIM/DMARC hoặc one-click trên Gmail/Outlook.
- Supabase Free chưa có backup/PITR và chưa diễn tập khôi phục; chỉ dùng dữ liệu cá nhân với rủi ro đã chấp nhận.
- Chưa có bằng chứng trong repo rằng monitor UptimeRobot và cảnh báo Telegram đã bật trên production; cần xác nhận trên VPS.
- `pnpm check:ui` quét 5 màn hình và các trạng thái chính bằng fixture; vẫn phải kiểm tra tay focus, reduced motion, zoom 200%, i18n và chất lượng âm thanh thật.
- Đợt dùng thử học tập 14 ngày (blueprint 7.4) chưa thực hiện.

**Review và phát hành:** mọi thay đổi vẫn cần người dùng review và gộp PR; agent không tự gộp. Gộp PR từ `main` vào `release-prd` sẽ kích hoạt `Deploy production` theo [ADR-008](docs/decisions/ADR-008-automatic-production-deploy.md).

Tài liệu nền: [thiết kế tổng thể](docs/product/PROJECT-BLUEPRINT.md), [kiến trúc](docs/architecture/ARCHITECTURE.md), [ADR-009](docs/decisions/ADR-009-cloudflare-supabase-prisma.md), [ADR-010](docs/decisions/ADR-010-rendered-ui-checks.md) và [quy tắc cho agent](AGENTS.md). Bằng chứng M1 lịch sử ở [M1-001-verification](docs/issues/M1-001-verification.md).
