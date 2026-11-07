# ADR-002 — PostgreSQL và migration ban đầu

**Trạng thái:** Đề xuất triển khai cho [CHAKRA-8](https://github.com/phanphongspvp/chakra/issues/8), chờ người dùng review. Không thay đổi trạng thái ADR-001.

**Cập nhật CHAKRA-59 (đã duyệt; Giai đoạn 1 đã triển khai trên máy):** [ADR-009](ADR-009-cloudflare-supabase-prisma.md) đã thay `pg` + `node-pg-migrate` bằng Prisma Client + Prisma Migrate trong mã nguồn; chưa deploy production. Giai đoạn 2 (Supabase) chưa triển khai. ADR này vẫn là lịch sử của lựa chọn ban đầu; phần `pg`/`node-pg-migrate` không còn là mã production.

## Lựa chọn

- PostgreSQL `17.11-bookworm` cho phát triển và CI: phiên bản cụ thể của nhánh còn được hỗ trợ, cùng ảnh ở hai môi trường. Đây là Compose phát triển, chưa phải cấu hình VPS. Khi nâng phiên bản cần review và chạy lại kiểm thử.
- Driver `pg` `8.23.1`: truy vấn SQL có tham số, pool tối đa 5 kết nối cho một tiến trình API, thời gian chờ kết nối 5 giây. Không thêm ORM cho ba trường dữ liệu ban đầu.
- `node-pg-migrate` `9.0.0`: migration SQL có phiên bản, lưu lịch sử trong `public.pgmigrations`, khóa chống chạy đồng thời và áp dụng các migration đang chờ trong một transaction. Chạy migration riêng trước khi chạy API; API không tự sửa schema khi khởi động.
- Chỉ backend nhập driver và công cụ migration. CLI migration dùng cùng kiểm tra URL với backend, chỉ in số migration hoặc lỗi tổng quát để tránh lộ URL, SQL chứa dữ liệu và thông tin xác thực. Khi lỗi, đối chiếu SQL trong Git và lịch sử trên database đích qua kết nối quản trị riêng.

## Schema người dùng

| Trường | Kiểu và ràng buộc | Mục đích |
| --- | --- | --- |
| `id` | `uuid`, khóa chính, mặc định `gen_random_uuid()` | Định danh ổn định, không gắn với cơ chế đăng nhập |
| `created_at` | `timestamptz NOT NULL`, mặc định thời điểm transaction | Thời điểm tạo |
| `updated_at` | `timestamptz NOT NULL`, mặc định thời điểm transaction, `>= created_at` | Thời điểm cập nhật gần nhất |

Lớp lưu trữ trả `id`, `createdAt`, `updatedAt`. Chưa có thao tác cập nhật; khi thêm thao tác đó phải đặt `updated_at` trong cùng câu lệnh cập nhật. Chưa cần trigger, email, mật khẩu, token hoặc endpoint người dùng. `findUserById` nhận UUID và trả `null` khi không tồn tại; kiểm tra dữ liệu tại HTTP sẽ bổ sung cùng endpoint được xác thực sau này.

## Vòng đời và kiểm thử

API yêu cầu `DATABASE_URL`, kiểm tra kết nối trước khi mở cổng và kết thúc pool qua hook `onClose` của Fastify. Lỗi trên kết nối nhàn rỗi được ghi bằng thông báo cố định. `/health` giữ phản hồi hiện có và chưa phải kiểm tra mức sẵn sàng của database.

Compose chỉ mở `127.0.0.1:55432`, dùng volume phát triển riêng. Mật khẩu minh họa trong Compose chỉ dành cho máy cá nhân. Kiểm thử dùng `TEST_DATABASE_URL` có tên database nền kết thúc bằng `_test`, tạo database ngẫu nhiên cho mỗi lần chạy rồi chỉ xóa database vừa tạo. Tài khoản kiểm thử cần quyền `CREATE DATABASE`; không dùng tài khoản sử dụng thật. Migration nâng cấp/lỗi thử được tạo trong thư mục tạm, không thêm schema nghiệp vụ giả vào sản phẩm.

`pnpm test` chạy kiểm thử đơn vị không cần PostgreSQL. `pnpm test:integration` bắt buộc có PostgreSQL thật; thiếu cấu hình/kết nối thì thất bại. CI chạy cả hai cùng bốn lệnh chất lượng gốc, chỉ khi PR sẵn sàng review.

## Quy trình cập nhật schema

Tạo migration mới, review SQL, áp dụng lên database tạm trống và database tạm có dữ liệu ở phiên bản trước. Giữ nguyên migration đã chia sẻ/áp dụng. Khi migration trong transaction lỗi, kiểm tra nguyên nhân và lịch sử trước khi thử lại; không đánh dấu giả đã chạy hoặc sửa trực tiếp lịch sử để bỏ qua lỗi. Với migration đã áp dụng, viết migration tiếp theo để sửa; thay đổi có thể mất dữ liệu phải có kế hoạch bảo toàn dữ liệu và quyền riêng trước khi thực hiện.

Trong issue này chưa triển khai sao lưu/khôi phục, nâng cấp PostgreSQL lớn hay migration trên dữ liệu sử dụng thật. Phải có quy trình vận hành phù hợp trước lần sử dụng thật đầu tiên.

Tham khảo: [PostgreSQL 17 release notes](https://www.postgresql.org/docs/17/release.html), [pg Pool](https://node-postgres.com/apis/pool), [node-pg-migrate](https://github.com/salsita/node-pg-migrate/tree/v9.0.0).
