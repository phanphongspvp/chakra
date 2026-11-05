# Lượt ghi âm — CHAKRA-17

Tài liệu này mô tả luồng ghi âm → chép lời → câu trả lời văn bản. Quyết định model/giới hạn nằm ở [ADR-006](../decisions/ADR-006-gemini-stt.md).

## Chạy trên máy

Giữ nguyên hướng dẫn chung ở README (`pnpm db:up`, `pnpm db:migrate`, `pnpm dev`). Mặc định `STT_PROVIDER=fake`: bấm **Ghi âm** sẽ nhận bản chép lời giả lập, không cần micro thật, không gọi mạng và không phát sinh phí.

Muốn thử Gemini thật, thêm vào `.env` (không commit) rồi khởi động lại `pnpm dev`:

```env
STT_PROVIDER=gemini
GEMINI_API_KEY=<khóa thật>
# STT_MODEL=gemini-3.5-flash-lite
```

Chỉ nhập nội dung luyện tập giả cho tới khi điều khoản dữ liệu của gói miễn phí và điều kiện sao lưu (#13) được xác minh.

## Hợp đồng API

Đường dẫn dưới đây là backend; trình duyệt thêm tiền tố `/api` qua Vite/nginx.

| Phương thức và đường dẫn | Yêu cầu | Kết quả |
| --- | --- | --- |
| `POST /conversations/:sessionId/turns/:turnId/audio` | Cookie phiên, `Origin` đúng, `Content-Type` là `audio/webm`, `audio/ogg` hoặc `audio/mp4`, header `X-Audio-Seconds` (1–120), body nhị phân | 200, cùng cấu trúc `{ turnId, input, status, answer }` như lượt văn bản |

`sessionId`/`turnId` là UUID; `turnId` do trình duyệt tạo và giữ nguyên khi gửi lại. `input` của kết quả là bản chép lời (1–2000 ký tự). Trạng thái:

- `replied`: có bản chép lời và câu trả lời.
- `failed`: chắc chắn chưa có câu trả lời (LLM bị từ chối rõ ràng); có thể thử lại bằng văn bản với đúng `turnId`/bản chép lời.
- `unknown`: không rõ nhà cung cấp đã xử lý chưa; **không** gửi lại cùng lượt.
- `transcribed`: đã có bản chép lời nhưng chưa có câu trả lời (ví dụ tiến trình dừng); gửi lại cùng lượt chỉ gọi LLM, không gọi lại STT.

Mã lỗi: 400 dữ liệu/định dạng/chữ ký/thời lượng không hợp lệ; 401 thiếu phiên; 403 sai Origin; 404 buổi không thuộc người dùng; 409 lượt đã/đang xử lý; 413 quá 5 MB; 415 MIME không hỗ trợ; 422 STT từ chối rõ ràng (được thử lại cùng lượt) hoặc không có lời nói (đã xử lý, phải ghi lượt mới); 429 hết hạn mức STT/LLM; 502 kết quả STT không xác định/không dùng được (bị chặn, bị cắt do `finishReason` khác `STOP`, sai cú pháp); 503 lỗi hệ thống hoặc yêu cầu bị hủy trước khi gọi STT (giao diện giữ bản ghi để gửi lại cùng lượt). Mọi phản hồi có `Cache-Control: no-store`.

## Luồng và chống trùng

1. Fastify đọc body nhị phân (giới hạn 5 MB), kiểm tra MIME, chữ ký container và header thời lượng trước khi làm việc tốn phí.
2. Service kiểm tra buổi thuộc đúng người dùng, khóa advisory theo buổi, rồi kiểm tra lượt đã tồn tại.
3. Nếu lượt chưa có, giữ chỗ hạn mức trong `stt_usage` (khóa chính `(session_id, turn_id)`) và commit **trước** khi gọi nhà cung cấp.
4. Âm thanh được ghi tạm, gọi STT với timeout 20 giây, rồi file tạm bị xóa trong `finally` ở mọi đường.
5. Bản chép lời được lưu thành lượt `transcribed` cùng lúc đánh dấu `stt_usage=done`, sau đó mới gọi LLM và cập nhật `replied`/`failed`/`unknown`.
6. Gửi lại cùng lượt: trả kết quả đã lưu; lượt `transcribed` tiếp tục LLM; lượt `failed` được thử lại; `unknown` và đang xử lý trả 409. Không tự thử lại ở backend.

## Giới hạn và quyền riêng tư

- Tối đa 5 MB, 120 giây khai báo, timeout 20 giây; 40 lượt/người/ngày, 200 lượt/ngày toàn hệ thống (UTC).
- Backend không giải mã media nên không xác minh độc lập thời lượng thật; xem giới hạn trong ADR-006.
- Không lưu âm thanh lâu dài; file tạm bị xóa sau xử lý và bị quét dọn khi khởi động/định kỳ.
- Không ghi âm thanh, bản chép lời, cookie, khóa hay thông điệp nhà cung cấp vào log.
- Web không nhận khóa nhà cung cấp và không gọi trực tiếp dịch vụ AI.

## Kiểm chứng

- Unit: cấu hình, MIME/chữ ký, kho tạm, adapter Gemini với `fetch` giả, trình ghi âm của trình duyệt.
- Tích hợp PostgreSQL thật: quyền A/B, luồng thành công, gửi lại/đồng thời, LLM lỗi sau STT, STT từ chối/không dùng được/hết giờ, hủy, hạn mức, lượt `transcribed` sót, ràng buộc database và log không chứa dữ liệu riêng tư.
- Giao diện: ghi âm thành công, từ chối quyền micro, lỗi mạng/503 + gửi lại cùng lượt, 502 bỏ bản ghi, hủy, lỗi 422/413, hiển thị lượt `transcribed`.
- **Chưa kiểm chứng:** gọi Gemini thật, âm thanh thật và điện thoại thật qua HTTPS (AC-05). Không tuyên bố đạt các mục này.
