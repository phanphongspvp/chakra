# ADR-001 — Các lựa chọn nền tảng cho monorepo

**Trạng thái:** Đề xuất triển khai, chờ xác nhận qua lần review PR đầu tiên.

**Bối cảnh:** Các quyết định sản phẩm đã được duyệt; lựa chọn công cụ cần được kiểm chứng và review trước khi chấp nhận.

ADR là bản ghi quyết định kiến trúc. Monorepo là một repo chứa nhiều ứng dụng/gói có liên quan.

## Đề xuất

- Một monorepo TypeScript, dùng pnpm workspaces để quản lý các gói.
- React + Vite cho web, Fastify cho API, một gói chung chứa hợp đồng dữ liệu không phụ thuộc nền tảng.
- Zod kiểm tra dữ liệu tại ranh giới hệ thống, Vitest chạy kiểm thử, ESLint kiểm tra quy tắc viết mã.
- Các lệnh gốc: `dev`, `lint`, `typecheck`, `test`, `build`.
- Ban đầu không dùng công cụ điều phối monorepo nặng; chỉ bổ sung khi có trở ngại build/phát triển đo được.

## Lý do

Giữ thay đổi của agent dễ review, tận dụng công cụ TypeScript dùng chung, hỗ trợ tách PWA/API và giữ nền tảng gọn cho giai đoạn đầu. Khi triển khai web tĩnh, không cần chạy máy chủ giao diện Node trên VPS RAM 2 GB.

## Hệ quả

- Kiểu dữ liệu chung không được kéo thư viện chỉ chạy ở máy chủ vào trình duyệt.
- Kết nối kiểm tra hoạt động của API trên máy cá nhân cần quy ước proxy/địa chỉ gốc.
- Đăng nhập/phân quyền, cơ sở dữ liệu và triển khai container thuộc các issue riêng.

## Lựa chọn triển khai M1-001 đang chờ review

- Node 24.x, tối thiểu và đã kiểm tra trên 24.7.0; pnpm 10.18.2. Phiên bản phụ thuộc trực tiếp được cố định trong `package.json` của từng gói; `pnpm-lock.yaml` ghi phiên bản của cả các phụ thuộc gián tiếp.
- React 19.3.1, Vite 8.3.4 / React plugin 6.1.2, Fastify 5.12.7, Zod 4.6.7, TypeScript 6.0.3, ESLint 10.13.0 / typescript-eslint 8.71.2 và Vitest 5.0.5. Giữ TypeScript dưới 6.1 để khớp giới hạn tương thích của typescript-eslint đã chọn; jsdom 27.4.0 hỗ trợ phiên bản Node cơ sở.
- API ở cổng nội bộ 3000; web ở cổng nội bộ 5173 và không tự đổi cổng. Vite chuyển tiếp `/api/*` tới API sau khi bỏ `/api`. File `.env` gốc là tùy chọn để đổi cổng; không cần thông tin đăng nhập.
- Dùng trực tiếp lệnh chạy đệ quy/song song của pnpm để điều phối. Gói chung được biên dịch thành ESM (mô-đun JavaScript) và khai báo kiểu trước khi chạy app hoặc các kiểm tra phụ thuộc. `tsc --watch`, `tsx watch` và Vite cập nhật khi mã thay đổi. Không thêm thư viện điều phối tác vụ.
- Hai app dùng bản đã biên dịch trong `dist` của gói chung. Nhờ vậy Node chạy được API sau build mà không cần ánh xạ tới mã TypeScript gốc hoặc công cụ đóng gói riêng. Lệnh gốc tự chuẩn bị đầu ra của gói chung.
- Tách việc tạo app API khỏi mở cổng và xử lý tín hiệu dừng, để kiểm thử bằng Fastify `inject` không cần cổng mạng. Kiểm thử web dùng jsdom và phản hồi fetch giả lập; không gọi mạng thật hoặc AI có tính phí trong kiểm thử thông thường.
- Giao diện kiểm tra API có trạng thái đang tải/thành công/không khả dụng, kiểm tra schema, giới hạn chờ năm giây và nút thử lại thủ công. Chỉ áp dụng cho yêu cầu health có thể gọi lại an toàn; không tạo cơ chế thử lại chung cho nhà cung cấp AI.
- Định tuyến khi sử dụng thật, nơi chạy hệ thống, CI, đăng nhập/phân quyền, lưu trữ và giọng nói chưa thuộc phạm vi này. Không tự động chấp thuận đổi phiên bản lớn của công cụ trong tương lai.
