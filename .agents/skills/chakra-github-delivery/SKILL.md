---
name: chakra-github-delivery
description: Chuẩn bị nhánh và bàn giao thay đổi của AI Speaking Companion bằng Git/GitHub CLI; commit, push, tạo hoặc cập nhật PR nháp khi đã được cho phép, xử lý feedback review hoặc chạy thử không ghi bên ngoài.
argument-hint: "[mã issue]"
disable-model-invocation: true
---

# Bàn giao GitHub

**Đầu vào:** issue GitHub/điểm dừng/quyền đã có trong phiên theo [hướng dẫn](../../../docs/issues/README.md), danh sách file thuộc phạm vi và bằng chứng từ [chakra-verify-change](../chakra-verify-change/SKILL.md). Thẩm quyền và thời điểm cập nhật thuộc [AGENTS.md](../../../AGENTS.md); không hỏi lại quyền đã có.

## Chuẩn bị trước khi sửa

1. Kiểm tra `git status --short --branch`, `git remote -v`, `gh repo view --json nameWithOwner,defaultBranchRef`. Repo phải là `phanphongspvp/chakra` và remote push tương ứng. Dùng `gh auth status` để kiểm tra quyền, không in token. Repo khác thì dừng thao tác GitHub và báo người dùng.
2. Lấy nhánh gốc từ `defaultBranchRef.name`; kiểm tra nhánh hiện tại, `gh pr list --repo phanphongspvp/chakra --state open --json number,headRefName,baseRefName,isDraft,url` và lịch sử issue/nhánh liên quan. Chỉ dùng PR khớp issue, nhánh và phạm vi; không dựa riêng tên gần giống. Tiếp tục nhánh/PR phù hợp nếu có; nhiều ứng viên chưa rõ thì hỏi. PR đã gộp/đóng không được tự mở lại hoặc tạo trùng.
3. Khi cần nhánh mới, fetch nhánh gốc và kiểm tra chênh lệch với trạng thái trên máy. Dùng quy ước nhánh trong hướng dẫn chọn issue. Không tạo nhánh mang theo commit không liên quan. Nếu có thay đổi của người dùng hoặc nhánh gốc khác biệt, giữ nguyên dữ liệu; dùng worktree riêng hoặc báo điểm xung đột. Worktree riêng: `git worktree add ../chakra-<mã-issue> -b <nhánh> <nhánh-gốc>`, chạy kiểm chứng trong worktree và không xóa worktree khi còn thay đổi chưa bàn giao. Không tự stash, reset hay ghi đè.

## Bàn giao sau kiểm chứng và review

4. Kiểm tra lại repo/nhánh, quyền, diff đầy đủ (gồm file chưa được Git theo dõi), kết quả kiểm chứng và review. Fetch nhánh gốc, kiểm tra xung đột bằng thao tác trên bản sao/worktree tạm nếu cần; không tự giải quyết mâu thuẫn nghiệp vụ. Không push khi còn lỗi ngăn nghiệm thu.
5. Chạy thử: chỉ trình bày kế hoạch qua chat, không tạo file nháp hay ghi bên ngoài. Chưa có quyền commit/push/PR: chuẩn bị kết quả để review rồi hỏi quyền; vẫn phải cập nhật issue ở bước cuối theo AGENTS.md. “Làm đến PR nháp” cho phép các bước bàn giao sau và không cần hỏi lại.
6. Kiểm tra cả vùng stage có file ngoài phạm vi không. Stage từng đường dẫn được phép, đọc `git diff --cached` và `git diff --cached --check`; kiểm tra bí mật mà không in giá trị. Tạo commit theo [quy tắc commit](../../../docs/COMMIT-RULES.md): không thêm hậu tố `by <agent name>` vào tiêu đề; agent thực hiện thì có trailer `AI-Model: <model>` đúng model đã dùng; không tra hoặc thêm email agent. Dev tự làm không thêm `by` và không cần `AI-Model`. Xác định model từ phiên trước khi commit; nếu không xác định được thì hỏi người dùng, không đoán. Giữ Author của dev, không đổi cấu hình danh tính Git hoặc sửa commit dùng chung. Sau commit, dùng `git log -1 --format=%B | git interpret-trailers --parse` để xác nhận `AI-Model` đã lưu và `git log -1 --format="%an <%ae>"` để đối chiếu Author; chỉ push khi đúng quy tắc.
7. Push nhánh công việc bằng `git push -u origin <nhánh>`, không push nhánh gốc hoặc force-push. Kiểm tra PR phù hợp lần nữa trước khi tạo để tránh trùng. PR chỉ cần tóm tắt và liên kết issue theo [mẫu PR](../../../.github/pull_request_template.md); truyền nội dung trực tiếp qua stdin với `--body-file -` bằng heredoc có dấu nháy, không tạo file Markdown nháp hay ghép nội dung chưa tin cậy vào shell.
8. Nếu chưa có PR, dùng `gh pr create --draft --repo phanphongspvp/chakra --base <nhánh-gốc> --head <nhánh> --title <tiêu-đề> --body-file -`. Nếu đã có PR nháp phù hợp, push và `gh pr edit <số> --repo phanphongspvp/chakra --body-file -`; PR đang mở để review thì hỏi trước khi đổi trạng thái sang nháp. Không tự chuyển sang sẵn sàng review, gộp hoặc đóng issue.
9. Bước cuối: cập nhật issue theo AGENTS.md bằng `gh issue edit <số> --repo phanphongspvp/chakra --body-file -` hoặc cập nhật bình luận bàn giao; nếu chưa có, dùng `gh issue comment <số> --repo phanphongspvp/chakra --body-file -`. Giữ yêu cầu gốc, đọc lại kết quả trên GitHub, rồi mới bàn giao URL/commit và yêu cầu người dùng review. Nếu chỉ bàn giao trên máy hoặc còn trở ngại, cũng ghi đúng kết quả đó lên issue.

## Nhận feedback review

Khi người dùng hoặc PR trả feedback:

1. Đọc hết trước khi sửa; nhắc lại yêu cầu bằng lời của mình, không phản hồi kiểu đồng ý cho có.
2. Xác minh feedback với code/PR đã gộp, AC và bằng chứng hiện có. Feedback mâu thuẫn quyết định đã gộp hoặc chưa rõ thì hỏi nguồn đúng trước khi sửa; người dùng quyết định sản phẩm nhưng agent vẫn phải nêu tác động và mâu thuẫn kỹ thuật.
3. Sửa từng mục, chạy lại kiểm chứng liên quan; nếu có quyền, push cùng nhánh. Không tạo commit rác hoặc mở rộng phạm vi.
4. Ghi kết quả xử lý vào issue/PR ở bước bàn giao cuối.

**Dấu hiệu dừng:** “feedback nói vậy”, “sửa cho xong” hoặc bỏ qua mâu thuẫn với code/PR đã gộp chỉ để làm hài lòng người review.

**Đầu ra:** issue đã cập nhật kết quả cuối, nhánh/commit/URL PR thực tế nếu có và trạng thái chờ review; chạy thử chỉ trả kế hoạch qua chat. Không tạo issue khác hoặc bình luận ngoài phạm vi được yêu cầu.

**Khi lỗi:** thiếu `gh` thì báo và hướng dẫn cài GitHub CLI; thiếu đăng nhập thì đề nghị người dùng chạy `gh auth login` (không yêu cầu gửi token). Mạng/quyền push/xung đột lỗi thì giữ thay đổi trên máy, báo lệnh và lỗi đã che bí mật. Nếu push thành công nhưng tạo PR lỗi, ghi rõ và tiếp tục từ nhánh đã push sau khi kiểm tra PR, không tạo commit/nhánh trùng. Không lách quyền hoặc thay cấu hình bảo mật.
