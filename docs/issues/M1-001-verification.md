# M1-001 — Triển khai và kiểm chứng

**Ngày:** 2026-10-17

**Trạng thái:** Đã kiểm chứng triển khai trên máy; chờ người dùng review mã/ADR và PR.

Các kết quả dưới đây là bằng chứng của lần thiết lập M1-001. Việc dịch hoặc sửa tài liệu không có nghĩa đã chạy lại các kiểm tra này.

## Phần đã bàn giao

- pnpm workspace gồm `apps/web` (React/Vite), `apps/api` (Fastify) và `packages/shared` (hợp đồng dữ liệu Zod).
- TypeScript kiểm tra chặt, ESLint, Vitest, phiên bản phụ thuộc trực tiếp cố định và lockfile để cài đúng phiên bản.
- Trang tối giản thích ứng màn hình, tiêu đề **AI Speaking Companion**, gọi `/api/health` qua Vite proxy. Có trạng thái đang tải, hoạt động tốt, không khả dụng, hết thời gian chờ và thử lại thủ công.
- `GET /health` trả HTTP 200 với `{"status":"ok"}`. Hai app cùng dùng `healthResponseSchema` từ `@companion/shared`; kiểu `HealthResponse` được suy ra từ schema.
- Các lệnh chạy/kiểm tra/build tại thư mục gốc, file môi trường mẫu không chứa bí mật và hướng dẫn cài đặt/xử lý sự cố.

Xem [README](../../README.md) để biết cấu trúc file và lệnh; [ADR-001](../decisions/ADR-001-foundation.md) ghi lựa chọn triển khai đang chờ review. Các ràng buộc của blueprint và kiến trúc đã duyệt được giữ nguyên.

## Kiểm tra đã thực hiện

Môi trường: Linux, Node **24.7.0**, pnpm **10.18.2**.

| Lệnh/kiểm tra | Kết quả đã quan sát |
| --- | --- |
| `pnpm install --store-dir /tmp/chakra-pnpm-store` | Đạt; cài 243 gói từ kho công khai, không cần thông tin đăng nhập |
| `pnpm lint` | Đạt ở cả ba gói và cấu hình ESLint gốc |
| `pnpm typecheck` | Đạt, gồm mã kiểm thử và cấu hình Vite |
| `pnpm test` | Đạt: shared 5, API 1, web 8; **14 đạt, 0 lỗi** |
| `pnpm build` | Đạt; tạo ESM/kiểu cho shared, JavaScript cho API và file web tĩnh |
| `pnpm dev` | Trình theo dõi shared/API và Vite chạy đồng thời; cả hai dịch vụ HTTP trên máy đều phản hồi |
| `curl -fi http://127.0.0.1:3000/health` | HTTP 200, JSON `{"status":"ok"}` |
| `curl -fi http://127.0.0.1:5173/api/health` | HTTP 200, JSON `{"status":"ok"}` qua proxy thật |
| Kiểm tra bản dựng API/shared | API có `app.js` / `server.js`; shared có `index.js` / `index.d.ts`; không kèm file kiểm thử |
| Rà mẫu thông tin bí mật trong mã | Không thấy mẫu token nhà cung cấp/khóa riêng rõ ràng; không có file `.env` thật |

Số kiểm thử còn được xác nhận bằng báo cáo JSON của Vitest cho từng gói (`vitest run --reporter=json --outputFile=…`). Kiểm thử dùng Fastify `inject` và fetch giả lập, không gọi nhà cung cấp thật.

Một bản sao source riêng tại `/tmp/chakra-m1-001-clean-mzdfmten` không chứa `node_modules`, `dist`, `.env` thật hoặc dữ liệu Git. Các lệnh sau cũng đạt tại đó:

```bash
pnpm install --offline --frozen-lockfile --store-dir /tmp/chakra-pnpm-store
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

Cách này kiểm chứng cài đặt sạch về thư viện và bản dựng bằng các gói đã tải cùng lockfile đã ghi lại. Lần cài đầu đã tải các gói từ kho công khai.

Sandbox (môi trường giới hạn quyền chạy) ban đầu chặn DNS tới npm, kết nối IPC của tsx và tiến trình con trong bước cài esbuild. Cài đặt và kiểm tra chạy trên máy đã thành công khi được thực thi ngoài sandbox.

## Bằng chứng trình duyệt

Chrome **152.0.7977.82**, điều khiển bằng Playwright đã có trên máy; không thêm thư viện tự động hóa trình duyệt vào repo.

Trong giao diện đã kiểm tra, “API connected” nghĩa là đã kết nối API; “API unavailable” nghĩa là API không khả dụng; “Check again” là nút kiểm tra lại.

| Kích thước màn hình | API hoạt động | Lỗi kết nối | Phục hồi thủ công | Bố cục/khi chạy |
| --- | --- | --- | --- | --- |
| Máy tính 1440 × 900 | API connected | API unavailable | API connected sau khi bấm “Check again” | Không tràn ngang, không có lỗi thực thi của trang |
| Điện thoại 375 × 812 | API connected | API unavailable | API connected sau khi bấm “Check again” | Không tràn ngang, không có lỗi thực thi của trang |

Trạng thái kết nối và phục hồi dùng API cùng Vite proxy đang chạy thật. Để tạo lỗi, công cụ trình duyệt chặn yêu cầu `/api/health` với lỗi `connectionrefused` (kết nối bị từ chối); bỏ chặn rồi bấm “Check again” thì kết nối lại được. Cách này mô phỏng lỗi mạng mà không dừng tiến trình khác. Ảnh chụp của cả hai kích thước đã được xem để kiểm tra bố cục.

- [Máy tính: đã kết nối](evidence/M1-001-desktop.png)
- [Điện thoại: đã kết nối](evidence/M1-001-mobile.png)
- [Điện thoại: không khả dụng](evidence/M1-001-unavailable.png)

Kiểm thử DOM tự động đã kiểm chứng giới hạn chờ năm giây, lỗi HTTP, JSON sai định dạng, phản hồi sai schema và hủy yêu cầu khi giao diện bị gỡ. Kiểm tra trình duyệt chưa bao gồm điện thoại thật, giọng nói hoặc cài PWA; các phần này ngoài phạm vi issue.

## Review và giới hạn còn lại

- Đã yêu cầu người dùng review mã M1-001 và ADR-001. Chưa đánh dấu issue hoàn tất trước khi được review.
- Git đã khởi tạo trên `main` và có commit nền tảng; remote `origin` đã cấu hình tới GitHub. PR vẫn chờ thực hiện. Chưa gộp PR hoặc triển khai.
- Chưa thêm đăng nhập/phân quyền, cơ sở dữ liệu, API nhà cung cấp, âm thanh, cài PWA, hạ tầng hoặc CI/triển khai. Chỉ tiếp tục các phần này qua issue sau đã được duyệt.
- Bản dựng chỉ lưu trên máy và được Git bỏ qua. Lệnh xem trước web tĩnh không chuyển tiếp API; dùng `pnpm dev` để chạy đầy đủ trên máy cho issue này.
- Tự động hóa trình duyệt dùng công cụ có sẵn trong môi trường hiện tại; các kiểm tra có thể dùng lại từ repo là Vitest và hướng dẫn kiểm tra trình duyệt thủ công.

Người dùng cần review mã, [lựa chọn nền tảng](../decisions/ADR-001-foundation.md) và ảnh chụp trước khi chấp nhận M1-001. Triển khai hệ thống vẫn cần cho phép riêng theo quy tắc dự án.
