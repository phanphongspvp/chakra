# ADR-011 — Phát âm câu ví dụ trong nhận xét cuối buổi

**Trạng thái:** Người dùng duyệt ngày 11/11/2026 cho [CHAKRA-96](https://github.com/phanphongspvp/chakra/issues/96): mở lại issue, đồng ý 6 đề xuất trong "Việc cần chốt" và chọn giữ nút + hiện lỗi thay cho ẩn nút. Đã triển khai, chờ review.

## Bối cảnh

- Mockup `05_feedback_ready` có nút phát và thời lượng cạnh câu ví dụ (`feedback.example`). Từ CHAKRA-93, màn nhận xét chỉ hiện câu này dạng chữ.
- TTS hiện có ([ADR-007](ADR-007-gemini-tts.md), [SPEECH](../architecture/SPEECH.md)) chỉ đọc câu trả lời của một lượt. Bảng `tts_usage` khóa theo `(session_id, turn_id)`, và `turn_id` là UUID của lượt hội thoại.
- Mỗi buổi có tối đa một dòng `conversation_feedback` (khóa `session_id`). `example` tối đa 300 ký tự và chỉ có khi `status = 'done'`. Nhận xét `done` không được tạo lại; chỉ nhận xét `failed` mới được thử lại.
- Mỗi lần tạo âm thanh mới đều gọi Gemini TTS, nên có thể phát sinh phí.

## Quyết định

1. **Phạm vi:** làm nút phát câu ví dụ trong đợt này. Người dùng phải bấm thì mới phát; không tự phát khi mở màn nhận xét.
2. **Chi phí:** dùng chung hạn mức TTS hiện có (`TTS_USER_DAILY_REQUESTS` = 40, `TTS_GLOBAL_DAILY_REQUESTS` = 200 theo ngày UTC). Mỗi lần gọi nhà cung cấp tốn một suất. Bấm lại khi file còn hạn thì dùng cache, không tốn suất.
3. **Cache:** tạo bảng mới `feedback_speech_usage`, khóa chính `(session_id, request_id)`. `request_id` là `conversation_feedback.request_id`, nên cache gắn với đúng buổi và đúng nội dung nhận xét. Các cột còn lại giống `tts_usage`: `user_id`, `day`, `status`, `characters`, `file_name`, `expires_at`, `attempts`, `reserved_at`. Khóa ngoại tới `conversations` có `ON DELETE CASCADE`, còn khóa ngoại tới `users` dùng `NO ACTION`, giống `tts_usage`. Bảng không lưu văn bản hay âm thanh.
   - Hạn mức được tính bằng tổng `attempts` của **cả hai** bảng `tts_usage` và `feedback_speech_usage` trong ngày. Cả hai luồng giữ chỗ dưới cùng khóa advisory nhóm 4, nên khi gửi đồng thời hạn mức không bị đếm thiếu.
   - Trạng thái, cách giữ chỗ, cách phát hiện giữ chỗ cũ, thời hạn file (`TTS_RETENTION_HOURS`), thư mục tạm và lịch dọn file dùng chung cơ chế của ADR-007.
4. **Contract:** `POST /conversations/:sessionId/feedback/speech`, cần cookie phiên, `Origin` đúng và body JSON rỗng `{}`. Kết quả là `200` với `audio/wav` và header `X-Speech-Cache: hit|miss`. Server chỉ đọc `example` đã lưu của buổi thuộc người dùng đang đăng nhập; không nhận chữ từ client. Mã lỗi dùng như endpoint của lượt: 400/401/403/404/409/410/429/502/503. Vì `example` tối đa 300 ký tự, ít hơn `TTS_MAX_CHARS` (400), nên câu ví dụ được đọc trọn; server vẫn đi qua hàm cắt văn bản hiện có để giữ chung giới hạn. Phản hồi là file nhị phân giống endpoint của lượt, nên `packages/shared` không cần thêm schema mới.
5. **Nhận xét chưa sẵn sàng:** buổi không thuộc người dùng, hoặc chưa có dòng nhận xét → `404`. Nhận xét chưa ở trạng thái `done`, hoặc `example` rỗng → `409`. Giao diện chỉ hiện nút phát khi nhận xét là `done` và có `example`. Thời lượng làm giống hàng phát của lượt AI: chỉ hiện `m:ss` sau khi người dùng bấm Phát và trình duyệt giải mã được WAV. Không tạo âm thanh trước chỉ để biết thời lượng, vì việc đó sẽ tốn phí khi người dùng chưa bấm. Khi API trả lỗi, giao diện làm giống hàng phát của lượt AI: giữ nút và hiện thông báo theo mã lỗi (`speechError.*`). Các lỗi 409/410/503 có thể khắc phục bằng cách bấm lại. Issue có ghi "ẩn nút khi API lỗi", nhưng ngày 11/11/2026 người dùng đã chọn cách này thay thế. Câu ví dụ dạng chữ vẫn luôn hiển thị.
6. **Không tự thử lại:** kết quả `unknown` (timeout, mất mạng, 5xx, phản hồi không dùng được) không được gọi lại cho cùng một nhận xét. Kiểm thử và CI chỉ dùng `TTS_PROVIDER=fake`.

## Phương án đã loại

- **Mở rộng `tts_usage`** bằng cột loại (`turn`/`feedback`) và khóa mới: hạn mức nằm ở một chỗ, nhưng phải đổi khóa chính của bảng đang chạy production và làm cột `turn_id` mất ý nghĩa rõ ràng.
- **Dùng `turn_id` tổng hợp** trong `tts_usage`: sửa ít nhất, nhưng `turn_id` sẽ không còn là mã của một lượt thật, dễ gây hiểu nhầm khi đọc dữ liệu hoặc khi thêm khóa ngoại sau này.

## Hệ quả

- Thêm một migration tạo bảng (không sửa bảng cũ), một route, một hàm dịch vụ và phần giao diện trong `PracticeFeedback`.
- Câu truy vấn hạn mức TTS phải cộng từ hai bảng. Nếu sau này có thêm loại âm thanh khác, nên xem lại cách gộp hạn mức.
- Cập nhật `SPEECH.md` và `ARCHITECTURE.md`. Contract trong `packages/shared` không đổi.
- Hạn mức hiện tính theo hai bảng, nên lượt nghe câu trả lời AI sẽ bị trừ cả những lần nghe câu ví dụ trong cùng ngày. Đây là hệ quả có chủ ý của quyết định dùng chung hạn mức.
