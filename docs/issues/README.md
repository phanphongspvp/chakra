# Làm việc với GitHub issue

GitHub issue là nơi duy nhất lưu yêu cầu, trạng thái và bằng chứng công việc. Thời điểm cập nhật và bước bàn giao cuối bắt buộc được quy định tại [AGENTS.md](../../AGENTS.md). Không tạo bản sao issue hay báo cáo Markdown cục bộ; tài liệu M1-001 có từ trước được giữ để tham khảo, không suy ra đã được người dùng chấp nhận.

## Chọn và tiếp tục

- Chọn issue từ yêu cầu mới nhất của người dùng, giữ URL/mã issue và quyền thực hiện trong ngữ cảnh phiên. Đọc issue bằng `gh issue view <số> --repo phanphongspvp/chakra`, gồm trạng thái, phụ thuộc và thông tin người dùng xác nhận.
- Có issue/nhãn trên GitHub không có nghĩa đã cho phép triển khai. Nếu chưa được chọn rõ hoặc phụ thuộc bắt buộc chưa được duyệt, hỏi trước phần phụ thuộc; tiếp tục phần độc lập đã được phép.
- Tiếp tục issue/nhánh/PR hiện tại, không tự chọn việc kế tiếp. Tạo issue mới trên GitHub khi người dùng yêu cầu; không tạo thêm hồ sơ trong repo.
- Ticket mới dùng tiền tố tiêu đề `[CHAKRA-X]` theo [quy tắc mã ticket](../COMMIT-RULES.md#ma-ticket), với `X` là số GitHub issue. Khi tạo bằng `gh issue create`, lấy số issue vừa tạo rồi cập nhật tiêu đề bằng `gh issue edit`; không đoán số trước và không tạo issue khác chỉ để lấy mã.
- Phân biệt **đã triển khai** (có thay đổi), **chờ review** (có kết quả để người dùng xem) và **hoàn tất** (người dùng đã chấp nhận, các tiêu chí/kiểm tra đạt). Không tự đóng issue hoặc coi review của AI là phê duyệt.

## Git và PR

- Nhánh gốc lấy từ GitHub. Nhánh công việc: `<feat|fix|docs|chore>/<mã-issue-viết-thường>-<mô-tả-ngắn>`, ví dụ `chore/dev-001-agent-workflow`.
- Commit tuân theo [quy tắc commit](../COMMIT-RULES.md): tiêu đề ngắn gọn bằng tiếng Anh, tiền tố theo ticket hoặc loại thay đổi. Không thêm hậu tố `by <agent name>` vào tiêu đề. Agent thực hiện thì có trailer `AI-Model: <model>`, không cần email agent; giữ Author của dev. Dev tự làm không thêm `by` và không cần `AI-Model`. Chỉ stage đường dẫn thuộc phạm vi đã review.
- PR tiếng Việt dùng [mẫu chung](../../.github/pull_request_template.md), tóm tắt ngắn và dẫn tới issue. Nội dung truyền trực tiếp qua stdin (`--body-file -`), không soạn file nháp cục bộ. Chi tiết thuộc [chakra-github-delivery](../../.agents/skills/chakra-github-delivery/SKILL.md).
- Chạy thử không ghi bên ngoài: chỉ đọc và trình bày kế hoạch qua chat, không commit/push hay tạo/cập nhật issue/PR. Ghi rõ bước cập nhật cuối chưa thực hiện trong chế độ này.

## Cài và dùng skill

Clone repo, cài công cụ theo [README](../../README.md), mở phiên Codex mới tại repo. Tám skill được quản lý phiên bản trong `.agents/skills/`, không cần sao chép vào cấu hình cá nhân. Nếu chưa nhận diện skill mới, mở lại phiên; đọc trực tiếp `SKILL.md` không thay thế bằng chứng tự nhận diện.

- [`$chakra-shape-issue`](../../.agents/skills/chakra-shape-issue/SKILL.md): làm rõ mục tiêu, phương án và tiêu chí nghiệm thu trước khi triển khai.
- `$chakra-deliver-issue`: triển khai issue đã chọn, đối chiếu quyết định đã gộp, theo điểm dừng người dùng yêu cầu.
- `$chakra-fix-bug`: tái hiện, tìm nguyên nhân, sửa và kiểm tra trước/sau.
- [`$chakra-systematic-debug`](../../.agents/skills/chakra-systematic-debug/SKILL.md): tìm nguyên nhân gốc trước khi sửa lỗi, kiểm thử hoặc hành vi bất thường.
- `$chakra-verify-change`: chạy kiểm chứng, quét bảo mật/quyền riêng tư, checklist UI và chuẩn bị bằng chứng.
- `$chakra-github-delivery`: chuẩn bị nhánh, bàn giao PR theo quyền đã có, xử lý feedback review và cập nhật issue cuối.
- [`$chakra-code-review`](../../.agents/skills/chakra-code-review/SKILL.md): review thay đổi Git bằng `ocr delegate` (OCR chọn file và quy tắc, agent tự review); cần CLI `ocr`, không cần cấu hình nhà cung cấp LLM.
- [`$chakra-writing-skills`](../../.agents/skills/chakra-writing-skills/SKILL.md): viết/sửa skill theo vòng kiểm chứng hành vi.

Chạy `pnpm check:agents` để kiểm tra khai báo tám skill, hướng dẫn bắt buộc, liên kết file nội bộ, tên script trong hướng dẫn, lệnh OpenCode của từng skill, skill mới chưa khai báo và cấu hình khớp giữa Claude Code/OpenCode/Antigravity (quyền `ask`/`deny`, quy tắc, `cc-safety-net`, hook lint dùng chung, MCP Playwright). Công cụ hỗ trợ frontmatter một dòng (`name`, `description`), đường dẫn liên kết Markdown và lệnh `pnpm <script>`; không đánh giá hành vi agent, anchor hoặc đích web. Khi chạy thử, đối chiếu tình huống thành công/lỗi từ issue GitHub; bằng chứng cuối cũng lưu ở đó.
