# Dấu hiệu mã xấu cơ bản cho trục "đúng chuẩn"

Danh sách dùng khi review trục **đúng chuẩn** ở bước 5 của [chakra-deliver-issue](SKILL.md). Nguồn: 12 code smell của Martin Fowler (_Refactoring_, chương 3).

Hai quy tắc ràng buộc:

- **Quy tắc của repo được ưu tiên.** Nếu [AGENTS.md](../../../AGENTS.md), `.claude/rules/` hoặc ADR cho phép điều mà danh sách này đánh dấu, bỏ dấu hiệu đó.
- **Luôn là nhận định.** Ghi dạng "có thể là Feature Envy", không ghi là vi phạm bắt buộc. Bỏ qua điều công cụ (ESLint, TypeScript) đã chặn.

Mỗi dòng: dấu hiệu là gì → cách sửa. Chỉ đối chiếu với phần trong diff.

- **Mysterious Name** (tên khó hiểu): tên hàm/biến/kiểu không cho biết nó làm gì hoặc chứa gì → đổi tên; không tìm được tên rõ thì thiết kế đang mơ hồ.
- **Duplicated Code** (mã lặp): cùng một khuôn logic xuất hiện ở nhiều đoạn hoặc file trong thay đổi → tách phần chung, gọi từ cả hai nơi.
- **Feature Envy** (thèm dữ liệu nơi khác): hàm dùng dữ liệu của đối tượng khác nhiều hơn của chính nó → chuyển hàm về chỗ dữ liệu đó.
- **Data Clumps** (cụm dữ liệu đi cùng): vài trường/tham số luôn đi cùng nhau → gom thành một kiểu và truyền kiểu đó.
- **Primitive Obsession** (lạm dụng kiểu cơ bản): chuỗi hoặc số đứng thay cho một khái niệm nghiệp vụ → tạo kiểu nhỏ riêng cho khái niệm đó.
- **Repeated Switches** (switch lặp lại): cùng một `switch`/chuỗi `if` theo cùng một kiểu lặp ở nhiều nơi → dùng một bảng ánh xạ chung hoặc đa hình.
- **Shotgun Surgery** (sửa rải rác): một thay đổi logic buộc sửa nhiều file rời rạc → gom phần cùng thay đổi vào một module.
- **Divergent Change** (một file nhiều lý do sửa): một file bị sửa vì nhiều lý do không liên quan → tách để mỗi module chỉ thay đổi vì một lý do.
- **Speculative Generality** (tổng quát hóa phòng xa): trừu tượng, tham số hoặc hook cho nhu cầu issue không yêu cầu → xóa, viết thẳng đến khi có nhu cầu thật.
- **Message Chains** (chuỗi gọi dài): chuỗi `a.b().c().d()` mà nơi gọi không nên phụ thuộc → giấu đường đi sau một hàm của đối tượng đầu.
- **Middle Man** (trung gian thừa): lớp/hàm chủ yếu chỉ chuyển tiếp lời gọi → bỏ, gọi thẳng đích thật.
- **Refused Bequest** (từ chối kế thừa): lớp con/bản cài đặt bỏ qua hoặc ghi đè phần lớn thứ được kế thừa → bỏ kế thừa, dùng ghép đối tượng.
