---
name: chakra-deliver-issue
description: Dùng khi người dùng yêu cầu làm một issue đã chọn trong AI Speaking Companion, hoặc làm đến PR nháp; chỉ làm trong phạm vi và quyền người dùng đã cho.
argument-hint: "[mã issue, ví dụ #15]"
---

# Triển khai issue

**Đầu vào:** yêu cầu người dùng, issue GitHub hiện tại và điểm dừng được cho phép theo [hướng dẫn chọn issue](../../../docs/issues/README.md). Thiếu lựa chọn/phê duyệt thì chỉ thu thập thông tin và hỏi; không tự duyệt.

1. Đọc [AGENTS.md](../../../AGENTS.md), [blueprint](../../../docs/product/PROJECT-BLUEPRINT.md), [kiến trúc](../../../docs/architecture/ARCHITECTURE.md), issue GitHub và đặc tả/ADR liên quan. Giữ quyền và công việc đã chọn khi tiếp tục phiên. Nếu tiêu chí nghiệm thu hoặc phạm vi còn mơ hồ, chốt trước bằng [chakra-shape-issue](../chakra-shape-issue/SKILL.md); không tự chọn cách hiểu có ảnh hưởng sản phẩm. Issue kế hoạch/tổng: đối chiếu tiêu chí hoàn tất cấp kế hoạch, không tự chọn issue con; chưa rõ quyền thì hỏi người dùng.
2. Giữ liên kết ngắn `AC → file → cách kiểm chứng → kết quả` trong ngữ cảnh phiên để bàn giao cuối; không tạo hồ sơ Markdown cục bộ hoặc tự cập nhật GitHub giữa chừng. Nêu giả định nhỏ, kế hoạch và phụ thuộc; mâu thuẫn lớn về quyết định đã duyệt cần đề xuất cụ thể/ADR và người dùng giải quyết trước phần phụ thuộc. Trước khi sửa, đối chiếu AC/gap với hành vi đã gộp ở vùng liên quan bằng `git log`/`gh pr list`; nếu issue hoặc mockup đề xuất ngược với code/PR đã gộp, dừng và hỏi người dùng chọn nguồn đúng, không mặc định issue mới hơn là đúng. Ghi quyết định đã chọn vào issue khi bàn giao.
3. Dùng bước chuẩn bị của [chakra-github-delivery](../chakra-github-delivery/SKILL.md) để kiểm tra repo, thay đổi đang có, nhánh gốc và nhánh/PR cần tiếp tục. Chưa cần quyền push để tạo nhánh trên máy.
4. Triển khai nhỏ, đúng tiêu chí nghiệm thu. Với tiêu chí kiểm thử được, trước khi viết kiểm thử, nêu các điểm kiểm thử (giao diện công khai sẽ kiểm thử, ví dụ route API hoặc hàm export của gói) kèm một dòng về việc mỗi điểm bắt được gì và bỏ sót gì, rồi chờ người dùng xác nhận; ưu tiên điểm đã có và điểm càng cao càng tốt. Làm theo lát dọc: mỗi vòng một kiểm thử thất bại (RED) → mã tối thiểu để đạt (GREEN) → vòng tiếp theo; viết lần lượt từng kiểm thử, xong vòng này mới sang vòng sau. Refactor thuộc bước review, ngoài vòng RED/GREEN. Nếu không kiểm thử tự động được, ghi lý do. Không sửa phần ngoài issue hoặc tự mở việc kế tiếp.
5. Dùng [chakra-verify-change](../chakra-verify-change/SKILL.md); sửa lỗi ngăn nghiệm thu trong phạm vi rồi chạy lại phần liên quan. Review toàn bộ diff theo hai trục tách riêng: **đúng yêu cầu** (so với AC; chỉ báo 3 loại, mỗi loại trích dòng AC liên quan: thiếu hoặc làm dở, có trong diff nhưng không được yêu cầu, làm sai yêu cầu) và **đúng chuẩn** (kiến trúc, bảo mật/quyền riêng tư, nguy cơ ảnh hưởng chức năng khác, và đối chiếu diff với [dấu hiệu mã xấu cơ bản](CODE-SMELLS.md) dưới dạng nhận định). Trục đạt không bù cho trục trượt. Dùng công cụ review có sẵn của phiên (ưu tiên chế độ không gọi mô hình bên ngoài, như OCR delegate nếu có); không cài hệ thống mới. Nếu không có, tự review và ghi rõ giới hạn. Ghi phát hiện với `file:dòng`, tác động và bằng chứng `lệnh → kết quả`; phát hiện không có bằng chứng tái hiện được thì bỏ. Luôn kết thúc bằng `Coverage: đã review <K> file / <L> khía cạnh → <R> phát hiện`, kể cả khi không có phát hiện.
6. Khi kiểm chứng/review đạt, dùng [chakra-github-delivery](../chakra-github-delivery/SKILL.md) theo quyền đã có. Nếu chỉ được làm trên máy, bàn giao diff và bằng chứng cụ thể trước khi hỏi quyền commit/push/PR.
7. Thực hiện bước cập nhật issue cuối bắt buộc trong [AGENTS.md](../../../AGENTS.md), kể cả khi chỉ làm trên máy hoặc còn trở ngại; sau đó báo kết quả và yêu cầu người dùng review.

**Đầu ra:** thay đổi đúng phạm vi, bảng AC có bằng chứng, kết quả kiểm tra/review, nhánh/PR nếu đã thực hiện và giới hạn còn lại; yêu cầu người dùng review. Chỉ ghi “chờ review”, không tự chấp nhận hay đóng issue.

**Khi lỗi:** không ghi hoàn tất nếu AC/kiểm tra/review còn lỗi. Báo lệnh, lỗi thực tế đã che bí mật, ảnh hưởng và phần tiếp tục được; không lách quyền hoặc đổi kiến trúc để vượt trở ngại. Chế độ chạy thử theo hướng dẫn chọn issue không ghi lên hệ thống bên ngoài.

**Dấu hiệu dừng:** “issue nói vậy”, “mockup đẹp hơn”, “PR đã gộp nhưng issue mới hơn” hoặc “người dùng có vẻ muốn” không thay thế việc đối chiếu code/PR và hỏi khi mâu thuẫn.
