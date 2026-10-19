# AI Speaking Companion

Ứng dụng luyện nói tiếng Anh, ưu tiên sử dụng trên điện thoại. Repo đã triển khai **M1-001: bộ khung chạy trên máy cá nhân** gồm trang React hiển thị trạng thái hoạt động của API Fastify, với cấu trúc dữ liệu dùng chung được kiểm tra bằng Zod.

## Ngôn ngữ của dự án

Tài liệu, yêu cầu, issue (phiếu công việc), PR (đề xuất gộp thay đổi), báo cáo và trao đổi với chủ dự án dùng **tiếng Việt dễ hiểu**. **Thông điệp commit dùng tiếng Anh**, ngắn gọn theo [quy tắc commit và mã ticket](docs/COMMIT-RULES.md). Tên kỹ thuật, đường dẫn, lệnh và định danh trong mã giữ nguyên. Quy tắc ngôn ngữ chi tiết nằm trong [AGENTS.md](AGENTS.md). Phần hội thoại và bài tập tiếng Anh tuân theo thiết kế học tập của sản phẩm.

## Công cụ cần có

- Node.js **24.7.0 hoặc bản 24.x mới hơn**; `.node-version` ghi phiên bản cơ sở đã kiểm tra.
- pnpm **10.18.2**; trường `packageManager` cố định phiên bản này.
- Kết nối tới kho gói npm công khai khi cài lần đầu. Không cần tài khoản, thông tin đăng nhập hoặc khóa API AI.

Nếu có Corepack, chạy `corepack enable` để sử dụng phiên bản pnpm đã chỉ định. Nếu không, cài pnpm 10.18.2 bằng công cụ quản lý Node bạn đang dùng.

## Cài đặt và chạy

Tại thư mục gốc của repo:

```bash
pnpm install
pnpm dev
```

`pnpm dev` biên dịch gói dữ liệu dùng chung, sau đó đồng thời chạy trình theo dõi thay đổi của gói này, API và Vite. Nhấn Ctrl+C để dừng.

| Thành phần | Địa chỉ trên máy | Kết quả mong đợi |
| --- | --- | --- |
| Web | http://localhost:5173 | Trang AI Speaking Companion; “API connected” nghĩa là đã kết nối API |
| API | http://localhost:3000/health | HTTP 200, `{"status":"ok"}` |
| Kết nối qua Vite | http://localhost:5173/api/health | Cùng phản hồi kiểm tra hoạt động của API |

Trình duyệt gọi `/api/health`. Vite bỏ phần `/api`, rồi chuyển yêu cầu tới `127.0.0.1:3000`. Cơ chế chuyển tiếp này được gọi là **proxy**. Chạy trên máy cá nhân không cần thêm thư viện CORS hay tên miền dùng thật. Trang web dùng schema Zod chung để kiểm tra cấu trúc phản hồi. Khi lỗi mạng, lỗi HTTP, dữ liệu sai hoặc chờ quá năm giây, trang hiển thị “API unavailable” (API không khả dụng). Nút “Check again” cho phép kiểm tra lại thủ công.

Cấu hình là tùy chọn: không có `.env` vẫn chạy với giá trị mặc định. Muốn đổi cổng API/web, sao chép `.env.example` thành `.env` ở thư mục gốc, sửa giá trị rồi chạy lại `pnpm dev`. Cả hai thành phần đọc file này; biến môi trường đã đặt trong cửa sổ dòng lệnh được ưu tiên. `API_HOST` mặc định chỉ cho phép truy cập nội bộ máy; cần giữ API truy cập được qua `127.0.0.1` để proxy hoạt động. Không đặt bí mật vào biến bắt đầu bằng `VITE_`, vì trình duyệt có thể đọc các biến này. Git bỏ qua file `.env` thật.

## Kiểm tra

Chạy đủ bốn lệnh từ thư mục gốc:

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

- **Lint:** kiểm tra quy tắc viết mã bằng ESLint ở các gói và file cấu hình gốc, gồm quy tắc về hướng nhập mã giữa các phần.
- **Typecheck:** kiểm tra kiểu dữ liệu bằng TypeScript ở chế độ chặt, gồm cả mã kiểm thử và cấu hình Vite.
- **Test:** kiểm thử schema dùng chung, API qua Fastify `inject` và trạng thái kết nối của giao diện với phản hồi giả lập. Không cần mở cổng mạng hay gọi AI thật.
- **Build:** tạo mã JavaScript và khai báo kiểu cho gói chung, mã JavaScript cho API và file web tĩnh trong thư mục `dist/` tương ứng. Mã kiểm thử không được đưa vào bản dựng API/gói chung.

Các gói được biên dịch theo thứ tự phụ thuộc. Lệnh `dev`, `typecheck`, `test` tự biên dịch gói chung trước, nên không cần chạy build riêng từ đầu. Gói chung không nhập mã của app, không dùng API riêng của nền tảng và không gây tác dụng phụ khi nạp.

Sau khi build, chạy API bằng:

```bash
pnpm --filter @companion/api start
```

`pnpm --filter @companion/web preview` chỉ xem trước các file web đã build và không cung cấp proxy API phục vụ phát triển. Dùng `pnpm dev` khi cần chạy và kiểm tra kết nối đầy đủ trên máy. Cách định tuyến trên môi trường sử dụng thật thuộc issue sau.

Trong lúc `pnpm dev` đang chạy, có thể kiểm tra kết nối bằng:

```bash
curl -i http://localhost:3000/health
curl -i http://localhost:5173/api/health
```

Kiểm tra trang ở chiều rộng máy tính và điện thoại. Để kiểm tra lỗi/phục hồi: dừng `pnpm dev`, chỉ chạy `pnpm --filter @companion/web dev`, tải lại trang và xác nhận “API unavailable”. Ở cửa sổ dòng lệnh khác, chạy `pnpm --filter @companion/api dev`, bấm “Check again” và xác nhận “API connected”. Gói chung phải được biên dịch từ lần chạy lệnh gốc trước đó.

## Kiểm tra PR bằng GitHub Actions

[Workflow kiểm tra PR](.github/workflows/ci.yml) chỉ chạy job khi PR vào `main` sẵn sàng review: khi mở PR thường, mở lại, chuyển từ nháp sang **Ready for review** hoặc cập nhật commit sau đó. Với PR nháp, job được đánh dấu **Skipped**, không cấp runner và không chạy các bước kiểm tra. Job **Quality checks** chạy trên runner Ubuntu 24.04 do GitHub cung cấp, dùng Node.js từ `.node-version` và pnpm từ `packageManager` trong `package.json`. Runner có sẵn `jq`; bước kiểm tra công cụ xác nhận cả ba công cụ trước khi cài phụ thuộc.

CI cài phụ thuộc bằng `pnpm install --frozen-lockfile`, rồi chạy tuần tự `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`. Lint bao gồm `pnpm check:agents`. Mỗi lệnh có bước riêng; khi một bước lỗi, job thất bại và các bước kiểm tra tiếp theo không chạy. Workflow không cần secret dự án, không gọi AI thật và không triển khai hệ thống.

Tên workflow, job, step, chú thích và thông báo tự viết trong cấu hình CI dùng tiếng Anh theo [quy tắc ngôn ngữ](AGENTS.md). Giữ nguyên log do công cụ sinh ra.

Để xem kết quả, mở PR → **Checks** → **Quality checks**, rồi mở bước lỗi để đọc log. Có thể xem lần chạy trong tab **Actions**, workflow **PR checks**. Để kiểm tra trên máy, dùng phiên bản công cụ ở phần Công cụ cần có, chạy `pnpm install --frozen-lockfile` và đủ bốn lệnh ở phần Kiểm tra. Sửa nguyên nhân rồi push commit mới trên PR sẵn sàng review để CI chạy lại; nếu lỗi tạm thời từ runner hoặc mạng, người có quyền có thể chọn **Re-run failed jobs** trong lần chạy trên GitHub. CI tự phản ứng theo sự kiện PR; agent không cần bấm chạy thủ công.

Workflow chỉ báo kết quả kiểm tra; cấu hình bắt buộc Checks trước khi gộp PR thuộc thiết lập bảo vệ nhánh riêng.

## Cấu trúc repo

```text
apps/
  api/src/          # Khởi tạo app, đường dẫn health, chạy máy chủ và kiểm thử inject
  web/src/          # Giao diện co giãn theo màn hình, gọi health và kiểm thử giao diện
packages/
  shared/src/       # healthResponseSchema và kiểu HealthResponse suy ra từ schema
docs/
  architecture/     # Ranh giới kiến trúc và các giai đoạn triển khai
  decisions/        # Quyết định nền tảng đang chờ người dùng review
  issues/           # Phạm vi công việc và bằng chứng kiểm tra
  product/          # Thiết kế sản phẩm đã duyệt
```

Hai app nhập `@companion/shared` qua tham chiếu `workspace:*`. Web và API không được nhập mã của nhau. Zod là thư viện phụ thuộc duy nhất khi chạy gói chung. Vite/React phục vụ web, Fastify phục vụ HTTP, Vitest chạy kiểm thử và pnpm điều phối các gói; không cần thêm công cụ điều phối tác vụ.

## Xử lý sự cố

- **Không có pnpm hoặc lỗi phiên bản:** kiểm tra `node --version`, `pnpm --version` và đối chiếu phần công cụ cần có. Dùng Corepack để kích hoạt phiên bản pnpm được chỉ định nếu có.
- **Cài đặt thất bại:** kiểm tra truy cập kho npm và phân giải tên miền DNS. Dùng `pnpm install --frozen-lockfile` để cài đúng phiên bản trong lockfile; không xóa lockfile để xử lý lỗi mạng.
- **Cổng đang được dùng:** dừng tiến trình chiếm cổng hoặc sửa `API_PORT` / `WEB_PORT` trong `.env` gốc. Vite báo lỗi thay vì tự đổi cổng; API ghi lỗi khởi động ra nhật ký.
- **API không khả dụng:** xem nhật ký API và chạy hai lệnh curl ở trên. Khởi động lại sau khi đổi cổng. Trang không tự thử lại; dùng “Check again”.
- **Không tìm thấy gói chung khi chạy riêng một app:** chạy `pnpm --filter @companion/shared build`, hoặc dùng các lệnh ở thư mục gốc để tự chuẩn bị gói này.
- **Không tạo được PR:** Git đã được khởi tạo trên `main`. Để tạo PR cần có commit và remote (repo từ xa) đã cấu hình; kiểm tra bằng `git status` và `git remote -v`.

## Quy trình agent trong repo

Đọc [hướng dẫn chọn issue](docs/issues/README.md); công việc được chọn theo yêu cầu người dùng và theo dõi trực tiếp trên GitHub. Bốn skill ở `.agents/skills/` hỗ trợ triển khai, sửa lỗi, kiểm chứng và bàn giao GitHub; mở phiên Codex mới tại repo để nhận diện skill. Ví dụ: “Làm công việc đang được chọn và đã duyệt, đến bước tạo PR nháp”. Yêu cầu này cho phép commit/push/PR nháp trong phạm vi; yêu cầu chỉ triển khai không cho phép commit/push/PR.

Cần Git, Codex và GitHub CLI (`gh`, đăng nhập bằng `gh auth login`) khi làm việc với GitHub. Lệnh `pnpm check:agents` cần thêm `jq` để đọc tên script theo quy ước repo; trên Ubuntu có thể cài `sudo apt install gh jq`. Không gửi token hoặc cấu hình cá nhân vào repo. Công cụ review của phiên được dùng lại, không bắt buộc cài hệ thống mới. Xem [GitHub #1](https://github.com/phanphongspvp/chakra/issues/1) để biết phạm vi và bằng chứng, [mẫu PR](.github/pull_request_template.md) để bàn giao.

Không tạo bản issue, báo cáo công việc hoặc bản nháp PR bằng Markdown cục bộ. Theo [AGENTS.md](AGENTS.md), bắt buộc cập nhật kết quả lên issue ở bước cuối; trong lúc làm chỉ cập nhật GitHub khi người dùng yêu cầu.

```bash
pnpm check:agents
```

## Phạm vi và review

Đăng nhập/phân quyền, cơ sở dữ liệu, API giọng nói/AI, tính năng học tập, cài PWA, container và triển khai hệ thống thuộc các issue riêng. CI hiện kiểm tra chất lượng PR; chưa build/push ảnh container hoặc triển khai lên môi trường sử dụng thật.

Trước khi mở rộng nền tảng, đọc [thiết kế tổng thể đã duyệt](docs/product/PROJECT-BLUEPRINT.md), [kiến trúc](docs/architecture/ARCHITECTURE.md), [quy tắc cho agent](AGENTS.md), [issue hiện tại](docs/issues/M1-001.md) và [ADR nền tảng](docs/decisions/ADR-001-foundation.md). Xem [bằng chứng kiểm tra](docs/issues/M1-001-verification.md) để biết các kiểm tra đã thực hiện và giới hạn.

Các lựa chọn nền tảng và mã nguồn cần được người dùng review trước khi gộp PR. Không tự động gộp PR hoặc triển khai.
