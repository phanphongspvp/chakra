# Chọn và tiếp tục công việc

Đây là nơi ghi **công việc được chọn**, không phải danh sách việc agent được tự động làm. Lời yêu cầu mới nhất của người dùng quyết định lựa chọn và quyền thực hiện; khi đổi issue, cập nhật bảng này. Nếu chưa chọn rõ, đọc tài liệu và hỏi trước khi triển khai. Có issue hoặc nhãn trên GitHub không đồng nghĩa đã cho phép làm.

| Công việc | Nguồn / đặc tả | Quyền và trạng thái | Phụ thuộc |
| --- | --- | --- | --- |
| **Đang chọn: DEV-001** | [GitHub #1](https://github.com/phanphongspvp/chakra/issues/1), [đặc tả và bằng chứng](DEV-001.md) | Người dùng yêu cầu “Implement issue 1”, sau đó “Tạo PR đi” trong phiên 2026-10-19; cho phép commit/push/tạo PR nháp. Đã triển khai và kiểm chứng, chờ người dùng review. | Dùng nền tảng hiện có; không cần và không suy ra việc chấp nhận M1-001. |
| M1-001 | [Đặc tả](M1-001.md), [bằng chứng](M1-001-verification.md) | Đã triển khai, **chờ người dùng review**, chưa hoàn tất. | Blueprint đã duyệt; ADR-001 còn chờ review. |

Trước khi sửa, đọc issue trên GitHub bằng `gh issue view 1 --repo phanphongspvp/chakra`, đặc tả liên quan và các quyết định theo [AGENTS.md](../../AGENTS.md). Nếu không truy cập được, báo lỗi và dùng bản nội dung do người dùng cung cấp; không đoán issue từ số thứ tự. Nếu phụ thuộc bắt buộc chưa được duyệt, nêu chính xác phần bị chặn và tiếp tục phần độc lập.

Phân biệt ba trạng thái:

- **Đã triển khai:** có thay đổi trên máy; bằng chứng kiểm tra được ghi riêng, không mặc nhiên đạt.
- **Chờ review:** đã có kết quả để người dùng xem; review của AI không phải phê duyệt.
- **Hoàn tất:** người dùng đã review và chấp nhận, các tiêu chí nghiệm thu và kiểm tra bắt buộc đều đạt. Không tự đóng issue hay chọn việc tiếp theo.

## Quy ước Git và bàn giao

- Nhánh gốc lấy từ GitHub, không đoán `main`. Nhánh công việc: `<feat|fix|docs|chore>/<mã-issue-viết-thường>-<mô-tả-ngắn>`, ví dụ `chore/dev-001-agent-workflow`.
- Thông điệp commit dùng tiếng Anh với tiền tố `feat:`, `fix:`, `docs:` hoặc `chore:`. Chỉ stage đường dẫn đã review thuộc phạm vi, tránh `git add .`.
- PR dùng [mẫu chung](../../.github/pull_request_template.md), tiêu đề/nội dung tiếng Việt. Quy trình chi tiết và xử lý lỗi thuộc [github-delivery](../../.agents/skills/github-delivery/SKILL.md).
- “Chạy thử, không ghi bên ngoài” nghĩa là chỉ đọc GitHub nếu được truy cập, lập kế hoạch commit/push/PR và báo điểm dừng; không commit, push, tạo/sửa PR, comment hoặc thay đổi issue. Có thể kiểm chứng trong bản sao tạm trên máy.

## Cài và dùng skill

Clone repo, cài công cụ theo [README](../../README.md), rồi mở **phiên Codex mới tại thư mục repo**. Bốn skill nằm trong `.agents/skills/`, được quản lý phiên bản cùng mã, không cần sao chép vào cấu hình cá nhân. Cấu trúc này theo [tài liệu skill của OpenAI](https://developers.openai.com/codex/skills/). Nếu phiên đang mở chưa thấy skill mới, mở lại phiên; có thể đọc trực tiếp `SKILL.md` để kiểm tra, nhưng không coi đó là bằng chứng tự nhận diện.

Ví dụ yêu cầu:

- `Dùng $deliver-issue làm DEV-001 đã chọn, chỉ thay đổi trên máy.`
- `Làm công việc đang được chọn và đã duyệt, đến bước tạo PR nháp.`
- `Dùng $fix-bug sửa lỗi đã mô tả trong issue đang chọn.`
- `Dùng $verify-change kiểm chứng thay đổi hiện tại.`
- `Dùng $github-delivery chạy thử bàn giao, không ghi lên GitHub.`

Chạy `pnpm check:agents` để kiểm tra khai báo bốn skill, liên kết file nội bộ và tên script trong tài liệu quy trình. Công cụ chỉ kiểm tra dạng frontmatter đơn giản đang dùng (`name` và `description` trên một dòng), đường dẫn của liên kết Markdown và lệnh `pnpm <script>`; không đánh giá nội dung hướng dẫn, anchor hoặc đường dẫn trên web. Thử tình huống hành vi theo [DEV-001](DEV-001.md); không suy ra khả năng bàn giao thật từ kiểm tra tĩnh.
