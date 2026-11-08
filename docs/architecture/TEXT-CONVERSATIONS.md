# Hội thoại văn bản — CHAKRA-15 (AI giả lập), CHAKRA-16 (LLM) và CHAKRA-35 (chủ đề)

## Chạy trên máy

Chạy PostgreSQL, migration và web/API theo README: `pnpm db:up`, `pnpm db:migrate`, `pnpm dev`. Dùng tài khoản thử do `pnpm account:create` cấp, đăng nhập và bấm **Buổi mới** trong mục **Luyện hội thoại**. Mặc định không cần khóa API hoặc tài khoản nhà cung cấp: backend dùng `fakeConversationProvider`. Từ CHAKRA-16 có thể chọn Gemini bằng `LLM_PROVIDER=gemini`; xem [ADR-005](../decisions/ADR-005-gemini-llm.md).

Gửi ít nhất ba tin nhắn tiếng Anh. Tin chứa “hello” nhận lời chào cố định; các tin khác nhận câu hỏi tiếp theo cố định. Đây là phản hồi giả lập để kiểm tra luồng, không phải bằng chứng về chất lượng học tập của AI.

Tải lại trang sẽ đọc danh sách buổi của người đang đăng nhập từ PostgreSQL và mở buổi được tạo gần nhất. Dùng danh sách chọn để mở buổi cũ. Không lưu bản chép lời, cookie hay thông tin buổi vào localStorage. Đăng xuất hoặc hết hạn phiên sẽ gỡ giao diện hội thoại.

Chỉ dùng dữ liệu giả khi điều kiện sao lưu trước lần dùng dữ liệu thật chưa được đáp ứng (#13 đang hoãn). Không triển khai VPS trong issue này.

## Hợp đồng API

Các đường dẫn bên dưới là đường dẫn backend. Trình duyệt thêm tiền tố `/api` khi gọi qua Vite/Caddy. Tất cả đều cần cookie phiên hợp lệ. POST cần `Origin` đúng `APP_ORIGIN` và `Content-Type: application/json`; dữ liệu đầu vào được kiểm tra bằng schema Zod trong `packages/shared`.

| Phương thức và đường dẫn | Nội dung yêu cầu | Kết quả |
| --- | --- | --- |
| `GET /topics/today` | Không có | 200, `{ date, topicId }` — chủ đề gợi ý ổn định theo người dùng và ngày UTC |
| `POST /conversations` | `{ topicId }` | 201, `{ id, createdAt, topic, topicTitle }` |
| `GET /conversations` | Không có | 200, danh sách `{ id, createdAt, topic, topicTitle }` của chính người dùng, mới nhất trước |
| `GET /conversations/:sessionId` | UUID trong đường dẫn | 200, `{ id, createdAt, topic, topicTitle, turns }` |
| `POST /conversations/:sessionId/turns` | `{ turnId, input }` | 200, `{ turnId, input, status, answer }` |

`sessionId` và `turnId` là UUID. `input` được cắt khoảng trắng hai đầu, dài 1–2000 ký tự theo schema JavaScript. Mỗi lượt có trạng thái `replied` với câu trả lời không rỗng (tối đa 2000 ký tự), `failed` với `answer: null` (chắc chắn chưa có kết quả), hoặc `unknown` với `answer: null` (không rõ nhà cung cấp đã xử lý/tính phí chưa; gửi lại cùng ID không gọi lại, cần gửi tin mới với ID mới). Lỗi nhà cung cấp giả lập được lưu dưới dạng `failed`; HTTP 200 lúc đó cho biết kết quả lượt đã được lưu, không có nghĩa đã có câu trả lời.

Mã lỗi: 400 khi dữ liệu không hợp lệ; 401 khi thiếu/hết hạn phiên; 403 khi POST không đáp ứng kiểm tra Origin/Content-Type; 404 cho buổi không tồn tại hoặc không thuộc người dùng; 409 khi dùng lại ID lượt với nội dung khác; 429 khi vượt hạn mức sử dụng AI (không lưu lượt). Lỗi hệ thống trả thông báo chung, không trả nội dung lỗi PostgreSQL hoặc nhà cung cấp. Các API dùng `Cache-Control: no-store` theo hook xác thực hiện có.

**Chủ đề:** `topicId` phải là một mã trong danh sách tĩnh `packages/shared/src/topics.ts`; mã lạ hoặc thiếu trường trả 400. Buổi học lưu mã ở `topic` và lưu tiêu đề tại thời điểm tạo ở `topicTitle` (cột `conversations.topic_title`), nên lịch sử vẫn hiện đúng tên khi danh sách chủ đề đổi. Buổi cũ có thể có `topic`/`topicTitle` là `null` (dữ liệu trước CHAKRA-35) và vẫn đọc/ghi lượt bình thường. Mỗi lượt gửi thêm chủ đề vào chỉ dẫn hệ thống gửi LLM, cắt tối đa 80 ký tự tiêu đề và 160 ký tự mô tả và tính trong `LLM_MAX_INPUT_TOKENS`; không đổi nhà cung cấp hay hạn mức. Giao diện lấy gợi ý từ `GET /topics/today`, cho đổi sang chủ đề khác trong danh sách tĩnh và gửi mã đã chọn khi tạo buổi.

## Chống trùng, thứ tự và phục hồi

- Backend lấy `userId` từ phiên, không nhận chủ sở hữu từ body/query/header. Truy vấn buổi đều có điều kiện người sở hữu.
- Khóa chính `(session_id, turn_id)` trong PostgreSQL chống bản ghi trùng. Một giao dịch khóa hàng buổi trước khi đọc/ghi lượt; các lượt cùng buổi xử lý lần lượt theo thứ tự lấy khóa. Không bảo đảm thứ tự thời gian gửi từ các thiết bị khác nhau.
- Lượt đã trả lời được gửi lại cùng ID/nội dung sẽ trả kết quả đã lưu và không gọi lại bản giả lập. Cùng ID nhưng nội dung khác trả 409. Retry của lượt `failed` cập nhật hàng cũ, giữ vị trí ban đầu.
- (CHAKRA-16) Khóa advisory theo buổi giữ thứ tự lượt mà không để giao dịch mở lúc chờ AI; hạn mức được giữ chỗ và commit trước khi gọi, rồi chốt sau. Timeout gọi AI mặc định 15 giây (`LLM_TIMEOUT_MS`); SQL tối đa 5 giây mỗi giao dịch ngắn. Không có hàng đợi hoặc tác vụ tự thử lại. Tối đa 3 lượt gửi giữ kết nối PostgreSQL cùng lúc để chừa kết nối cho yêu cầu khác. Chi tiết trong ADR-005.
- Giao diện giữ ID và nội dung của lần gửi chưa xác nhận trong bộ nhớ và có nút **Thử lại cùng lượt**. Lượt `failed` đã lưu có thể được mở lại sau reload bằng **Chuẩn bị thử lại**, rồi gửi cùng ID. **Tải lại hội thoại** đọc lại dữ liệu đã lưu và xóa bản nhập đang giữ trên giao diện.
- Nội dung học tập không được ghi log. Logger server chỉ ghi phương thức HTTP, không ghi URL/query/body; cookie và header xác thực được che theo cấu hình hiện có.

## Kiểm chứng và giới hạn

Chạy `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`. Chạy `pnpm test:integration` với `TEST_DATABASE_URL` trỏ tới PostgreSQL thử có hậu tố `_test` theo README. Các bộ tích hợp tự tạo/xóa database ngẫu nhiên của riêng mình; không dùng database có dữ liệu thật.

Bộ kiểm thử hội thoại dùng PostgreSQL thật cho quyền A/B, ba lượt và mở lại app, chống trùng/gửi đồng thời, nội dung xung đột, lỗi/timeout và phục hồi, ràng buộc database và log không chứa dữ liệu riêng tư. Bộ giao diện kiểm tra tạo buổi, ba lượt, tải lại, giữ ID khi lỗi mạng, phục hồi lượt thất bại và xóa nội dung khi phiên bị thu hồi.

Từ CHAKRA-35, mỗi buổi mới gắn với một chủ đề tĩnh và chủ đề được gửi trong chỉ dẫn LLM; không có AI thật, âm thanh, góp ý cuối buổi, phân trang lịch sử hoặc PWA. Danh sách và nội dung buổi được tải toàn bộ, phù hợp lượng dữ liệu thử nhỏ. (Đã xử lý ở CHAKRA-16: không còn giữ giao dịch trong lúc chờ AI.) Việc tự thử lại bản giả lập là an toàn vì không có phí/tác dụng phụ; điều này không cho phép tự thử lại lời gọi nhà cung cấp thật khi kết quả chưa rõ.

Từ CHAKRA-36, màn Luyện tập có nút **Gợi ý** mở bảng nổi phía trên cụm nhập liệu, hiện lần lượt ba mức tĩnh của chủ đề: từ vựng, cấu trúc câu và câu trả lời mẫu. Bảng có nút ẩn, đóng bằng Escape và tự đóng khi đổi buổi; cụm nhập liệu dính đáy giữ nguyên chiều cao. Kho gợi ý nằm trong `packages/shared/src/hints.ts`; bấm gợi ý không gửi lượt, không gọi LLM/TTS và không làm đổi dữ liệu buổi học. Buổi cũ không có chủ đề hoặc chủ đề chưa có gợi ý thì ẩn nút. Không thay đổi hợp đồng API hay cơ sở dữ liệu, nên không cần chạy `pnpm test:integration` cho thay đổi này. Dịch câu hỏi của AI sang tiếng Việt được hoãn: chỉ làm ở issue sau khi chốt cách tính hạn mức, chống trùng và không tự thử lại khi kết quả chưa rõ.
