# Quy tắc commit và mã ticket

Đây là nguồn hướng dẫn chính về mã ticket và thông điệp commit của repo, áp dụng cho cả dev và agent. Quyền tạo ticket, commit, push và PR vẫn theo [AGENTS.md](../AGENTS.md) và [hướng dẫn issue](issues/README.md).

<a id="ma-ticket"></a>

## Mã ticket

Ticket mới có tiêu đề dạng `[CHAKRA-X] <mô tả tiếng Việt>`, trong đó `X` là số GitHub issue. Ví dụ, issue #12 có tiêu đề `[CHAKRA-12] Thêm bài luyện nói`.

Không bắt buộc đổi tên ticket đã tồn tại. Commit cho ticket cũ vẫn dùng mã từ số GitHub issue: issue #3 có tiêu đề `DEV-002 — Chuẩn hóa quy tắc commit` thì commit dùng `[CHAKRA-3]`.

## Định dạng commit

| Thay đổi | Agent thực hiện | Dev tự thực hiện và tự commit |
| --- | --- | --- |
| Thuộc ticket | `[CHAKRA-X] <short description> by <agent name>` | `[CHAKRA-X] <short description>` |
| Ngoài ticket | `<type>: <short description> by <agent name>` | `<type>: <short description>` |

Commit thuộc ticket bắt đầu bằng đúng mã ticket; không bắt buộc thêm tiền tố loại thay đổi. Ngoài ticket, dùng các tiền tố hiện có:

| Tiền tố | Dùng khi | Ví dụ agent thực hiện |
| --- | --- | --- |
| `feat` | Thêm chức năng | `feat: add lesson preview by Codex` |
| `fix` | Sửa lỗi | `fix: correct health check by Claude` |
| `docs` | Thay đổi tài liệu | `docs: clarify setup steps by Codex` |
| `chore` | Bảo trì hoặc cấu hình công cụ | `chore: update lint config by Codex` |

Ngoài ticket có thể thêm scope (phạm vi) theo dạng `<type>(<scope>): <short description>`, ví dụ `chore(web): update lint config by Codex`.

## Nội dung và người thực hiện

- Tiêu đề và phần mô tả commit, nếu có, dùng tiếng Anh. Giữ nguyên tên kỹ thuật, đường dẫn và định danh.
- Viết ngắn gọn, cụ thể về thay đổi; ưu tiên một dòng. Không bắt buộc phần thân hoặc mô tả dài khi không cần thiết.
- Nếu agent viết mã hoặc thực hiện thay đổi, thêm `by <agent name>` ở cuối tiêu đề, cả khi thuộc ticket và ngoài ticket. Ghi tên agent thực sự thực hiện, như `Codex` hoặc `Claude`, không chép tên trong ví dụ nếu agent khác làm.
- Dev tự thực hiện thay đổi và tự commit thì không cần `by`. Nếu dev chỉ commit thay đổi do agent thực hiện, vẫn ghi nhận agent.
- Mỗi commit có một mục đích rõ ràng. Chỉ stage file thuộc phạm vi đã kiểm tra; không commit bí mật hoặc dữ liệu riêng tư.
- Không sửa lịch sử commit cũ chỉ để áp dụng quy tắc mới.

Ví dụ cho ticket #12:

```text
[CHAKRA-12] Add speaking lesson by Codex
[CHAKRA-12] Fix lesson validation by Claude
[CHAKRA-12] Add speaking lesson
```

Dòng cuối áp dụng cho dev tự thực hiện và tự commit. Tương tự, `chore: update lint config` hợp lệ khi dev tự làm thay đổi ngoài ticket.

## Ví dụ sai và cách sửa

| Bối cảnh | Thông điệp sai | Cách sửa |
| --- | --- | --- |
| Codex làm ticket #12, thiếu mã | `feat: add speaking lesson by Codex` | `[CHAKRA-12] Add speaking lesson by Codex` |
| Codex làm ticket #12, sai mã | `[CHAKRA-13] Add speaking lesson by Codex` | `[CHAKRA-12] Add speaking lesson by Codex` |
| Codex sửa tài liệu ngoài ticket, thiếu tiền tố | `Clarify setup steps by Codex` | `docs: clarify setup steps by Codex` |
| Codex làm ticket #12, thiếu agent | `[CHAKRA-12] Add speaking lesson` | `[CHAKRA-12] Add speaking lesson by Codex` |
| Codex sửa tài liệu ngoài ticket, thiếu agent | `docs: clarify setup steps` | `docs: clarify setup steps by Codex` |
| Codex sửa lỗi ngoài ticket, mô tả rỗng | `fix: by Codex` | `fix: correct health check by Codex` |
| Codex làm ticket #12, mô tả chung chung | `[CHAKRA-12] Update by Codex` | `[CHAKRA-12] Add speaking lesson by Codex` |
| Codex sửa tài liệu ngoài ticket, mô tả tiếng Việt | `docs: làm rõ cài đặt by Codex` | `docs: clarify setup steps by Codex` |

Đây là quy tắc áp dụng khi soạn và review commit. Repo chưa bổ sung hook, thư viện kiểm tra commit hoặc CI để cưỡng chế tự động.
