---
name: chakra-shape-issue
description: Dùng khi yêu cầu hoặc issue trong AI Speaking Companion còn mơ hồ về mục tiêu/phạm vi, có nhiều cách làm, hoặc cần chốt thiết kế và tiêu chí nghiệm thu trước khi viết mã.
argument-hint: "[mã issue hoặc mô tả tính năng]"
---

# Định hình issue

**Đầu vào:** yêu cầu người dùng, issue GitHub hiện tại (nếu có) và các quyết định đã duyệt trong [AGENTS.md](../../../AGENTS.md). Skill này chỉ làm rõ và chốt cách hiểu; không triển khai mã.

1. **Đọc trước khi hỏi.** Đọc [blueprint](../../../docs/product/PROJECT-BLUEPRINT.md), [kiến trúc](../../../docs/architecture/ARCHITECTURE.md), issue, ADR trong `docs/decisions/` và mã liên quan. Không hỏi điều tài liệu hoặc mã đã trả lời. Nêu ngắn gọn hiện trạng: phần nào đã có, thay đổi sẽ chạm vào đâu.
2. **Tách điều đã biết và điều còn mở.** Viết lại yêu cầu trong 2–4 câu: mục tiêu, người dùng hưởng lợi, lý do. Liệt kê điều còn thiếu mà câu trả lời sẽ làm thay đổi thiết kế; không hỏi chi tiết nhỏ có thể chọn mặc định. Hỏi theo vòng: mỗi vòng gồm mọi câu đã đủ điều kiện để hỏi ngay (không phụ thuộc câu khác còn mở), đánh số `Q1`, `Q2`…, mỗi câu kèm `➡️ đề xuất: …` và viết sao cho trả lời "đồng ý" là chấp nhận đề xuất. Câu phụ thuộc câu còn mở để sang vòng sau. Thông tin tra được trong repo/công cụ thì agent tự tra, chỉ hỏi người dùng quyết định. Chờ trả lời rồi mới tính vòng tiếp; xong khi không còn câu mở.
3. **Đề xuất phương án.** Khi có nhiều cách làm, trình bày 2–3 phương án ngắn gồm cách làm, ưu/nhược điểm, chi phí và rủi ro; nêu phương án đề xuất và lý do. Không chốt thay người dùng khi các phương án khác nhau về sản phẩm, dữ liệu hoặc phạm vi.
4. **Viết đặc tả đủ để triển khai.** Chọn độ dài theo việc: thay đổi nhỏ thì một đoạn; việc lớn mới có đủ mục. Đặc tả gồm: mục tiêu, ngoài phạm vi, tiêu chí nghiệm thu kiểm chứng được, ảnh hưởng kiến trúc/dữ liệu/bảo mật, cách kiểm thử, giả định và câu hỏi còn mở. Tiêu chí nghiệm thu phải nêu hành vi quan sát được, không chỉ “hoạt động đúng”.
5. **Chốt với người dùng.** Trình đặc tả để người dùng sửa hoặc chấp thuận; nêu rõ điều gì sẽ làm nếu họ không phản hồi (chờ, không tự triển khai). Chỉ sau khi chốt mới chuyển sang [chakra-deliver-issue](../chakra-deliver-issue/SKILL.md).
6. **Lưu đúng nơi.** Giữ đặc tả trong ngữ cảnh phiên. Không tạo file Markdown cục bộ. Khi người dùng yêu cầu lưu, cập nhật issue GitHub theo quyền đã có; giữ nguyên yêu cầu gốc và dùng lại mục/bình luận thay vì tạo trùng. Quyết định kiến trúc lớn cần ADR theo quy ước repo, không tự sửa quyết định đã duyệt.

**Đầu ra:** bản đặc tả đã chốt trong phiên (hoặc trên issue nếu được yêu cầu), danh sách tiêu chí nghiệm thu, giả định, rủi ro và bước tiếp theo rõ ràng.

**Khi lỗi:** thiếu thông tin từ người dùng thì dừng ở câu hỏi, không tự điền giả định ảnh hưởng sản phẩm. Nếu yêu cầu mâu thuẫn với blueprint/ADR, nêu mâu thuẫn và đề xuất cách xử lý; không tự đổi quyết định đã duyệt. Nếu người dùng muốn làm ngay, ghi nhận các giả định đã chấp nhận rồi mới chuyển sang triển khai.
