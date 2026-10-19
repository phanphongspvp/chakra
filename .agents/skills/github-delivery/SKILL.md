---
name: github-delivery
description: Chuẩn bị nhánh và bàn giao thay đổi của AI Speaking Companion bằng Git/GitHub CLI; commit, push và tạo hoặc cập nhật PR nháp khi đã được cho phép, hoặc chạy thử không ghi bên ngoài.
---

# Bàn giao GitHub

**Đầu vào:** issue/điểm dừng/quyền đã có trong phiên theo [sổ công việc](../../../docs/issues/README.md), danh sách file thuộc phạm vi và bằng chứng từ [verify-change](../verify-change/SKILL.md). Thẩm quyền chung thuộc [AGENTS.md](../../../AGENTS.md); không hỏi lại quyền đã có.

## Chuẩn bị trước khi sửa

1. Kiểm tra `git status --short --branch`, `git remote -v`, `gh repo view --json nameWithOwner,defaultBranchRef`. Repo phải là `phanphongspvp/chakra` và remote push tương ứng. Dùng `gh auth status` để kiểm tra quyền, không in token. Repo khác thì dừng thao tác GitHub và báo người dùng.
2. Lấy nhánh gốc từ `defaultBranchRef.name`; kiểm tra nhánh hiện tại, `gh pr list --repo phanphongspvp/chakra --state open --json number,headRefName,baseRefName,isDraft,url` và lịch sử issue/nhánh liên quan. Chỉ dùng PR khớp issue, nhánh và phạm vi; không dựa riêng tên gần giống. Tiếp tục nhánh/PR phù hợp nếu có; nhiều ứng viên chưa rõ thì hỏi. PR đã gộp/đóng không được tự mở lại hoặc tạo trùng.
3. Khi cần nhánh mới, fetch nhánh gốc và kiểm tra chênh lệch với trạng thái trên máy. Dùng quy ước nhánh trong sổ công việc. Không tạo nhánh mang theo commit không liên quan. Nếu có thay đổi của người dùng hoặc nhánh gốc khác biệt, giữ nguyên dữ liệu; dùng worktree riêng hoặc báo điểm xung đột. Không tự stash, reset hay ghi đè.

## Bàn giao sau kiểm chứng và review

4. Kiểm tra lại repo/nhánh, quyền, diff đầy đủ (gồm file chưa được Git theo dõi), kết quả kiểm chứng và review. Fetch nhánh gốc, kiểm tra xung đột bằng thao tác trên bản sao/worktree tạm nếu cần; không tự giải quyết mâu thuẫn nghiệp vụ. Không push khi còn lỗi ngăn nghiệm thu.
5. Chạy thử hoặc chưa được cho phép ghi GitHub: chỉ liệt kê file, đề xuất thông điệp commit, nhánh, nhánh gốc và nội dung PR cụ thể; dừng trước commit/push/PR. Yêu cầu quyền chỉ sau khi kết quả đã sẵn sàng review. “Làm đến PR nháp” cho phép các bước sau và không cần hỏi lại.
6. Kiểm tra cả vùng stage có file ngoài phạm vi không. Stage từng đường dẫn được phép, đọc `git diff --cached` và `git diff --cached --check`; kiểm tra bí mật mà không in giá trị. Commit theo quy ước tiếng Anh trong sổ công việc. Không sửa commit dùng chung.
7. Push nhánh công việc bằng `git push -u origin <nhánh>`, không push nhánh gốc hoặc force-push. Kiểm tra PR phù hợp lần nữa trước khi tạo để tránh trùng. Viết nội dung tiếng Việt theo [mẫu PR](../../../.github/pull_request_template.md) vào file tạm rồi dùng `--body-file`; không ghép nội dung chưa tin cậy vào chuỗi shell.
8. Nếu chưa có PR, dùng `gh pr create --draft --repo phanphongspvp/chakra --base <nhánh-gốc> --head <nhánh> --title <tiêu-đề> --body-file <file>`. Nếu đã có PR nháp phù hợp, push và `gh pr edit <số> --repo phanphongspvp/chakra --body-file <file>`; PR đang mở để review thì hỏi trước khi đổi trạng thái sang nháp. Không tự chuyển sang sẵn sàng review, gộp hoặc đóng issue. Bàn giao URL, commit, bằng chứng và yêu cầu người dùng review.

**Đầu ra:** nhánh/commit/URL PR thực tế hoặc kế hoạch chạy thử, bảng AC và trạng thái chờ review. Không tự comment hay tạo issue khác.

**Khi lỗi:** thiếu `gh` thì báo và hướng dẫn cài GitHub CLI; thiếu đăng nhập thì đề nghị người dùng chạy `gh auth login` (không yêu cầu gửi token). Mạng/quyền push/xung đột lỗi thì giữ thay đổi trên máy, báo lệnh và lỗi đã che bí mật. Nếu push thành công nhưng tạo PR lỗi, ghi rõ và tiếp tục từ nhánh đã push sau khi kiểm tra PR, không tạo commit/nhánh trùng. Không lách quyền hoặc thay cấu hình bảo mật.
