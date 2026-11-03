---
name: chakra-fix-bug
description: Tái hiện, tìm nguyên nhân và sửa lỗi của issue đang chọn trong AI Speaking Companion; dùng khi có lỗi, hồi quy hoặc kiểm thử thất bại, rồi dùng lại kiểm chứng và bàn giao chung.
argument-hint: "[mã issue hoặc mô tả lỗi]"
---

# Sửa lỗi

**Đầu vào:** issue GitHub được chọn/cho phép theo [hướng dẫn](../../../docs/issues/README.md), bước tái hiện, mong đợi/thực tế và môi trường; đọc các quyết định theo [AGENTS.md](../../../AGENTS.md).

1. Chuẩn bị repo/nhánh theo [chakra-github-delivery](../chakra-github-delivery/SKILL.md). Giữ tiêu chí thành công và liên kết lỗi → file → cách kiểm chứng trong ngữ cảnh phiên; không tạo bản Markdown theo dõi lỗi.
2. Tái hiện bằng kiểm thử hoặc thao tác nhỏ nhất; ghi lệnh, đầu vào đã loại dữ liệu nhạy cảm và kết quả lỗi trước sửa. Chưa tái hiện được thì thu thập thêm bằng chứng, nêu điều còn thiếu; không tự nhận đã tìm được nguyên nhân.
3. Dùng [chakra-systematic-debug](../chakra-systematic-debug/SKILL.md) để khoanh vùng và xác định nguyên nhân gốc từ bằng chứng trước khi sửa. Chọn bản sửa nhỏ nhất; không refactor ngoài phạm vi. Khi xung đột quyết định đã duyệt, xử lý theo [chakra-deliver-issue](../chakra-deliver-issue/SKILL.md).
4. Thêm/chỉnh kiểm tra tránh lỗi lặp lại phù hợp mức rủi ro. Với kiểm thử tự động, xác nhận cùng kiểm thử thất bại trước sửa và đạt sau sửa (dùng bản sao tạm nếu cần; không ghi đè thay đổi của người dùng). Nếu chỉ kiểm tra thủ công được, ghi lý do, bước tái hiện trước/sau và giới hạn.
5. Dùng [chakra-verify-change](../chakra-verify-change/SKILL.md), bước review của [chakra-deliver-issue](../chakra-deliver-issue/SKILL.md), rồi [chakra-github-delivery](../chakra-github-delivery/SKILL.md) theo quyền đã có. Kết thúc bằng bước cập nhật issue bắt buộc trong AGENTS.md; không tự cập nhật giữa chừng nếu người dùng chưa yêu cầu.

**Đầu ra:** bằng chứng tái hiện, nguyên nhân, bản sửa, kiểm tra trước/sau, kết quả kiểm chứng/review và yêu cầu người dùng review.

**Khi lỗi:** không tái hiện được hoặc chưa chứng minh bản sửa giải quyết lỗi thì báo rõ; không coi kiểm thử không liên quan đạt là bằng chứng hết lỗi. Nếu sau ba lần sửa lỗi vẫn còn, dừng và dùng [chakra-systematic-debug](../chakra-systematic-debug/SKILL.md). Tiếp tục phần độc lập, giữ issue hiện tại và không tự ghi hoàn tất.
