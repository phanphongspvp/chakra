# ADR-005 — LLM Gemini và kiểm soát chi phí

**Trạng thái:** Đề xuất triển khai cho CHAKRA-16, chờ review. **Đề xuất thay đổi một quyết định đã duyệt:** blueprint 5.2 ghi "bắt đầu bằng API OpenAI"; người dùng chọn Gemini 2.5 Flash-Lite (gói miễn phí) để tiết kiệm chi phí trong giai đoạn thử nghiệm. Blueprint và các ADR trước chưa được sửa; người dùng cần chấp nhận ADR này thì quyết định mới có hiệu lực.

## Phương án

- **Nhà cung cấp:** Gemini `gemini-3.5-flash-lite` qua REST `generateContent`, gọi bằng `fetch` (không thêm SDK) trong `apps/api/src/conversations/gemini-provider.ts`. Ban đầu dùng 2.5 Flash-Lite; từ CHAKRA-29 chuyển sang 3.5 Flash-Lite vì dòng 2.5 chỉ mở cho project đã dùng trước đó. Giao diện `ConversationProvider` giữ nhà cung cấp tách biệt; thêm adapter OpenAI sau này không cần sửa nghiệp vụ. Bản giả lập vẫn là mặc định (`LLM_PROVIDER=fake`) và là thứ duy nhất CI/kiểm thử dùng.
- **Khóa:** `GEMINI_API_KEY` chỉ là biến môi trường của backend (`.env` đã bị Git bỏ qua; trên VPS ở `/opt/chakra/.env`). Khóa đi qua header `x-goog-api-key`, không nằm trong URL, thông báo lỗi hay log. Web không nhập mã nhà cung cấp. Backend không khởi động nếu `LLM_PROVIDER=gemini` mà thiếu khóa.
- **Chỉ dẫn:** trả lời 1–2 câu ngắn (dưới 30 từ) bằng từ thông dụng cho người học A1–A2, hỏi tiếp một câu dễ, không sửa lỗi của người học trong hội thoại.
- **Ngữ cảnh:** các lượt `replied` của đúng buổi (đã kiểm tra chủ sở hữu), lấy từ mới nhất lùi về tối đa `LLM_CONTEXT_TURNS`, dừng khi vượt `LLM_MAX_INPUT_TOKENS`. Lượt `failed`/`unknown` không đưa vào. Từ CHAKRA-132, chỉ dẫn còn có tối đa 150 token bộ nhớ (hồ sơ đếm và tối đa 2 ghi chú cùng chủ đề của chính người dùng, mỗi ghi chú ≤200 ký tự); khối này tự co lại khi đầu vào dài để không vượt ngân sách.

## Giá trị cấu hình (đã thống nhất, đổi bằng biến môi trường)

| Biến | Mặc định | Ý nghĩa |
| --- | --- | --- |
| `LLM_MODEL` | `gemini-3.5-flash-lite` | Mã model |
| `LLM_TIMEOUT_MS` | 15000 | Hết giờ mỗi lần gọi; không thử lại |
| `LLM_MAX_INPUT_TOKENS` | 1500 (tối thiểu 900) | Ngân sách đầu vào (chỉ dẫn + ngữ cảnh + tin mới) |
| `LLM_MAX_OUTPUT_TOKENS` | 150 | Giới hạn đầu ra gửi cho nhà cung cấp |
| `LLM_CONTEXT_TURNS` | 6 | Số lượt gần nhất tối đa |
| `LLM_USER_DAILY_REQUESTS` / `LLM_USER_DAILY_TOKENS` | 40 / 66000 | Hạn mức mỗi người dùng mỗi ngày UTC |
| `LLM_GLOBAL_DAILY_REQUESTS` / `LLM_GLOBAL_DAILY_TOKENS` | 200 / 330000 | Hạn mức toàn hệ thống mỗi ngày UTC |

## Chi phí và hạn mức

- Gói miễn phí: chi phí tiền bằng 0, nên hệ thống **không** quy đổi ra tiền và không có biến đơn giá. Hạn mức đếm số yêu cầu và token. Nếu sau này chuyển sang gói trả phí, chi phí ước tính = token đã dùng × đơn giá chính thức tại thời điểm đó (đơn giá lấy từ trang giá của nhà cung cấp, không ghi cứng trong mã).
- **Giữ chỗ trước khi gọi:** ước lượng đầu vào = ⌈số ký tự / 3⌉ cho chỉ dẫn + ngữ cảnh + tin mới (bảo thủ cho tiếng Anh), cộng `LLM_MAX_OUTPUT_TOKENS`. Giao dịch ngắn khóa advisory toàn hệ thống, cộng mức dùng trong ngày (đã chốt dùng số thực tế, chưa chốt dùng mức giữ chỗ), từ chối bằng HTTP 429 nếu sẽ vượt bất kỳ hạn mức nào, rồi ghi hàng `llm_usage` và **commit trước khi gọi**. Vì thế gửi đồng thời hoặc khởi động lại giữa chừng không làm hạn mức bị đánh giá thấp.
- **Chốt sau khi gọi:** dùng `usageMetadata.totalTokenCount` nếu có, nếu không thì giữ mức đã giữ chỗ. Lỗi bị từ chối rõ ràng ghi 0 token (vẫn tính một yêu cầu).
- `llm_usage` chỉ lưu `user_id`, mã buổi/lượt, ngày và số token; không lưu nội dung học tập hay bí mật.
- Hạn mức tính theo ngày UTC. Giới hạn của Google (tốc độ/ngày) là lớp ngoài; hạn mức của chúng ta không thay thế và không phụ thuộc vào nó.

## Hành vi lỗi và chống trùng

| Tình huống | Lượt lưu | Gửi lại cùng `turnId` |
| --- | --- | --- |
| Có kết quả hợp lệ | `replied` | Trả kết quả đã lưu, không gọi lại |
| HTTP 4xx (từ chối rõ ràng) | `failed` | Được gọi lại (chắc chắn chưa có kết quả/phí) |
| Phản hồi không hợp lệ (không phải JSON, rỗng, bị chặn, quá 2000 ký tự) | `failed`, tính số token thực tế nếu nhà cung cấp báo, nếu không thì mức giữ chỗ | Được gọi lại (người dùng chủ động gửi) |
| Hết giờ, lỗi mạng, 5xx, lỗi không phân loại được | `unknown`, giữ chỗ vẫn chưa chốt | Trả `unknown`, **không gọi lại**; người dùng gửi tin mới với `turnId` mới |
| Tiến trình dừng giữa chừng | Lần gửi lại thấy giữ chỗ chưa chốt → ghi `unknown` | Như trên |
| Vượt hạn mức | Không lưu gì (HTTP 429) | Gửi lại sau khi có hạn mức |

Không có tự thử lại ở backend. Lượt đang xử lý giữ khóa advisory theo buổi, nên gửi đồng thời cùng `turnId` chỉ gọi nhà cung cấp một lần và các lượt khác của buổi chờ tới lượt. Khóa này không giữ giao dịch mở trong lúc chờ AI (khác thiết kế giả lập của CHAKRA-15).

Mỗi lượt gửi vẫn giữ một kết nối PostgreSQL suốt lúc chờ khóa và chờ AI. Vì pool chỉ có 5 kết nối, mỗi tiến trình API cho tối đa 3 lượt gửi giữ kết nối cùng lúc; lượt thứ 4 trở đi chờ trong bộ nhớ (không giữ kết nối), nên đăng nhập và đọc hội thoại vẫn còn kết nối.

Mỗi lần nhà cung cấp không trả kết quả dùng được, backend ghi log mức `warn` chỉ gồm loại lỗi (`rejected`, `invalid`, `timeout`, `error`) và mã HTTP nếu có; không ghi nội dung hội thoại, thông điệp lỗi của nhà cung cấp hoặc khóa.

## Giới hạn đã biết và chưa kiểm chứng

- **Chưa gọi Gemini thật.** Adapter chỉ được kiểm thử bằng `fetch` giả; chất lượng câu trả lời với A1–A2, độ chính xác của `usageMetadata` và định dạng phản hồi thật cần một đợt kiểm tra riêng được người dùng cho phép.
- **Quyền riêng tư gói miễn phí chưa được xác minh.** Cần đọc điều khoản dữ liệu của Google cho gói miễn phí (dữ liệu đầu vào có thể được dùng để cải thiện sản phẩm) trước khi dùng dữ liệu thật. Cho đến khi #13 và điều kiện này được đáp ứng, chỉ nhập nội dung luyện tập giả.
- Gói miễn phí có thể thay đổi giới hạn hoặc điều khoản; adapter được giữ nhỏ để thay thế.
- Ước lượng token là xấp xỉ; mức dùng thực tế có thể khác.
- Từ CHAKRA-29 (31/10/2026), `compose.prod.yaml` truyền `LLM_PROVIDER=gemini` và `GEMINI_API_KEY` (đọc từ `.env` trên VPS) vào container API; thiếu khóa thì Compose dừng trước khi thay container. Production mặc định `LLM_MODEL=gemini-3.5-flash-lite` và `LLM_MAX_OUTPUT_TOKENS=1000`; dòng 2.5 chỉ mở cho project đã dùng trước đó nên không dùng cho khóa mới. Khóa vẫn không nằm trong repo, ảnh Docker hay gói web.
