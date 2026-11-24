# ADR-014 — Mức CEFR A1/A2/B1 thuộc từng buổi luyện

**Trạng thái:** Hướng đã được chủ dự án duyệt trong phiên triển khai issue #149 ngày 21/11/2026, cập nhật sau khi dùng thử cùng ngày. Đã triển khai, **chờ review**. ADR này thay phần độ khó của CHAKRA-120 và CHAKRA-131.

## Bối cảnh

Màn Luyện tập có hai điều khiển khó hiểu: nhóm **Dễ hơn/Tiêu chuẩn/Khó hơn** (CHAKRA-120) và checkbox **Tự điều chỉnh độ khó** (CHAKRA-131). Trong khi đó mỗi chủ đề đã có sẵn mức CEFR (`packages/shared/src/topics.ts`: `morning-routines` A1, `your-hometown` A2, `work-and-study` B1) nhưng chưa được dùng để dựng chỉ dẫn cho AI. Người học phải tự chọn độ khó trước khi biết mức nào phù hợp.

## Quyết định

- Bỏ hai điều khiển độ khó cũ; thêm bộ chọn **A1/A2/B1** cho buổi đang luyện. Mức chỉ áp dụng cho lượt AI kế tiếp; lượt, bản dịch và góp ý đã lưu không đổi.
- Buổi mới bắt đầu ở mức của chủ đề (`Topic.level`); không có chủ đề hoặc dữ liệu cũ không suy được thì dùng `A1`. Dải mức chỉ `A1`, `A2`, `B1`, không thêm B2.
- **Mức thuộc buổi, không ghi nhớ theo tài khoản.** Không có cột mức trên `users` và không có `users.default_level`; buổi mới luôn lấy mức của chủ đề. Đổi chủ đề giữa buổi giữ nguyên mức đang luyện.
- API: `PATCH /conversations/:sessionId/level` với `{ level }` kiểm tra chủ sở hữu, idempotent, 400 khi giá trị lạ, 404 khi không thuộc người dùng, 409 khi buổi đã kết thúc. Phản hồi lượt trả `level` thay `difficulty`; bỏ `autoAdjustedFrom`. Xóa `PATCH .../difficulty`, module `auto-difficulty`, `difficulty-service`, `GET/PATCH /preferences` và `users.auto_difficulty`.
- Chỉ dẫn LLM dùng `LEVEL_INSTRUCTIONS`: A1 câu rất ngắn dưới 12 từ, từ thông dụng, thì hiện tại đơn, tránh thành ngữ/phrasal verb/conditional; A2 câu 12–18 từ, quá khứ/tương lai đơn giản, hỏi về trải nghiệm của người học; B1 câu tự nhiên tới khoảng 25 từ, có connector, thêm câu hỏi “why/how”. Câu mở `SYSTEM_PROMPT` trở nên trung tính, bỏ “CEFR level A1-A2”.
- Giao diện: bộ chọn mức thay nhóm độ khó, bỏ checkbox tự điều chỉnh, thông báo tự đổi và nút Hoàn tác. Modal đổi chủ đề chỉ hiện tiêu đề + mô tả, bỏ badge mức vì mức không phải thuộc tính của chủ đề; thẻ chủ đề màn hình chính vẫn hiện mức vì đó là mức buổi mới sẽ bắt đầu.
- Migration xóa `conversations.difficulty`, `conversations.auto_difficulty_hold_until`, `users.auto_difficulty`, thêm `conversations.level TEXT NOT NULL` với CHECK A1/A2/B1 và backfill buổi cũ theo chủ đề. **Migration xóa dữ liệu là không hoàn tác**; chỉ tạo file trong mã, không chạy lên production khi chưa có xác nhận riêng của chủ dự án.

## Hệ quả

- Buổi cũ chỉ còn một mức CEFR suy từ chủ đề nên lựa chọn easier/harder trước đây bị mất.
- Người quen chọn B1 cho chủ đề A1 phải chọn lại mỗi buổi; đây là đánh đổi đã chốt để mức chủ đề giữ ý nghĩa.
- Ba chỉ dẫn mức mới chưa được đo `usageMetadata` thật; độ dài tương đương chỉ dẫn cũ nên ngân sách token và số lời gọi LLM/TTS không đổi.
- Bỏ `/preferences` là thay đổi hợp đồng API; trong repo chỉ web dùng nên không có client ngoài bị ảnh hưởng.
