# ADR-006 — Nhận dạng giọng nói bằng Gemini và kiểm soát chi phí

**Trạng thái:** Đề xuất triển khai cho CHAKRA-17, chờ review. Trong phiên làm việc, người dùng chọn **Gemini audio** thay vì OpenAI/Whisper và chấp nhận gói giới hạn 5 MB, 120 giây/lượt, timeout 20 giây, 40 lượt/người/ngày và 200 lượt/ngày toàn hệ thống. Việc chọn model cụ thể (`STT_MODEL`) và chất lượng chép lời thật vẫn cần review/kiểm tra.

## Bối cảnh

Issue #17 yêu cầu thống nhất model STT, định dạng âm thanh, dung lượng/thời lượng tối đa, timeout và ngân sách trước khi triển khai. Blueprint 5.2 ghi "bắt đầu bằng API OpenAI"; ADR-005 đã chuyển LLM sang Gemini 2.5 Flash-Lite để dùng gói miễn phí. Người dùng chọn Gemini cho STT để không phát sinh khóa/chi phí mới.

Tài liệu Gemini (tham khảo ngày 26/10/2026) liệt kê `audio/webm`, `audio/ogg`, `audio/m4a` trong các MIME âm thanh được hỗ trợ, nên không cần chuyển mã `webm/opus` của trình duyệt. Tài liệu cũng ghi 32 token cho mỗi giây âm thanh và giới hạn inline khoảng 20 MB.

## Phương án

- **Nhà cung cấp:** Gemini qua REST `generateContent`, gọi bằng `fetch` (không thêm SDK) trong `apps/api/src/stt/gemini-provider.ts`. Giao diện `SttProvider` giữ nhà cung cấp tách biệt; `STT_PROVIDER=fake` là mặc định và là thứ duy nhất CI/kiểm thử dùng.
- **Model:** `STT_MODEL`, mặc định `gemini-3.5-flash-lite` (hỗ trợ audio, chi phí thấp). Có thể đổi sang model khác mà không sửa nghiệp vụ; chất lượng chép lời của model mặc định chưa được kiểm chứng. Dòng 2.5 chỉ mở cho project đã dùng trước đó.
- **Khóa:** `GEMINI_API_KEY` chỉ ở backend, đi qua header `x-goog-api-key`; không nằm trong URL, log, thông báo lỗi hay gói web. API không khởi động nếu `STT_PROVIDER=gemini` mà thiếu khóa.
- **Chỉ dẫn:** model chỉ chép lời tiếng Anh, trả văn bản thuần, không thêm nhãn/thời gian/bình luận; không có hiểu biết nào khác. Phản hồi rỗng là không có lời nói (422, không gọi lại lượt đó). Phản hồi bị chặn, bị cắt (`finishReason` khác `STOP`), sai cú pháp hoặc dài quá 2000 ký tự bị coi là không dùng được (502). Dòng 2.5 dùng `thinkingBudget: 0`; dòng 3.x dùng `thinkingLevel` (`minimal`, hoặc `low` cho 3.8) vì cấu hình thinking đã đổi. Adapter đọc âm thanh từ file tạm, không nhận Buffer trong bộ nhớ.
- **Định dạng:** chỉ nhận `audio/webm`, `audio/ogg`, `audio/mp4` do MediaRecorder tạo ra; kiểm tra chữ ký container (`EBML`, `OggS`, `ftyp`) trước khi gọi nhà cung cấp.
- **Thời lượng:** trình duyệt tự dừng ở 120 giây và gửi header `X-Audio-Seconds`; backend từ chối nếu thiếu, không phải số nguyên hoặc ngoài 1–`STT_MAX_SECONDS`. Backend **không giải mã media** nên không xác minh độc lập được thời lượng thật; xem phần giới hạn.
- **Dung lượng:** tối đa 5 MB (`STT_MAX_BYTES`), kiểm tra ở bộ đọc body của Fastify và trong service.
- **Timeout:** 20 giây (`STT_TIMEOUT_MS`); hết giờ thì hủy lời gọi và không tự thử lại.
- **Hạn mức:** đếm số lượt ghi âm theo ngày UTC, giữ chỗ trong `stt_usage` trước khi gọi, giống `llm_usage`. Mặc định 40 lượt/người/ngày, 200 lượt/ngày toàn hệ thống. Mỗi lượt tối đa 120 giây nên chi phí mỗi lượt bị chặn theo thiết kế; gói miễn phí hiện không quy đổi ra tiền.

## Giá trị cấu hình (đổi bằng biến môi trường)

| Biến | Mặc định | Ý nghĩa |
| --- | --- | --- |
| `STT_PROVIDER` | `fake` | `fake` hoặc `gemini` |
| `STT_MODEL` | `gemini-3.5-flash-lite` | Mã model Gemini dùng cho audio |
| `STT_TIMEOUT_MS` | 20000 | Hết giờ mỗi lần gọi STT; không thử lại |
| `STT_MAX_BYTES` | 5242880 | Dung lượng âm thanh tối đa |
| `STT_MAX_SECONDS` | 120 | Thời lượng khai báo tối đa mỗi lượt |
| `STT_USER_DAILY_REQUESTS` | 40 | Hạn mức lượt/người/ngày UTC |
| `STT_GLOBAL_DAILY_REQUESTS` | 200 | Hạn mức lượt toàn hệ thống/ngày UTC |

`packages/shared` không phụ thuộc Gemini; web chỉ gửi file và header thời lượng, không bao giờ thấy khóa.

## Chống trùng và phục hồi

- Backend lấy `userId` từ phiên; mọi truy vấn buổi đều kèm điều kiện chủ sở hữu.
- Cặp `(sessionId, turnId)` ổn định. `stt_usage` có khóa chính theo cặp này và là nơi giữ chỗ + trạng thái STT.
- Khóa advisory theo buổi giữ thứ tự với các lượt văn bản/ghi âm khác trong cùng buổi. Lượt ghi âm giữ khóa trong lúc chờ STT rồi LLM.
- Sau khi STT thành công, bản chép lời được lưu vào `conversation_turns.input` với trạng thái `transcribed` **trước** khi gọi LLM. Vì vậy LLM lỗi, hết hạn mức hoặc tiến trình dừng vẫn không làm mất bản chép lời và không chạy lại STT.
- Gửi lại cùng lượt đã có câu trả lời trả kết quả đã lưu; lượt `transcribed` chỉ tiếp tục LLM; lượt `failed` do LLM có thể thử lại bằng văn bản với đúng bản chép lời.
- STT bị từ chối rõ ràng (4xx) ghi `failed` và cho phép thử lại (chắc chắn chưa phát sinh phí). Timeout/5xx/phản hồi không dùng được ghi `unknown` và **không** cho gọi lại cùng lượt để tránh tính phí lần hai.

## Dữ liệu tạm và quyền riêng tư

- Âm thanh được ghi tạm vào `os.tmpdir()/chakra-stt` (quyền thư mục 0700, file 0600), xóa trong `finally` ở đường thành công, lỗi, hết giờ và hủy.
- Khi API khởi động và định kỳ mỗi 5 phút, file cũ hơn 5 phút bị quét xóa để xử lý file sót sau sự cố tiến trình.
- Không lưu âm thanh lâu dài; chỉ bản chép lời được lưu trong PostgreSQL.
- Log chỉ ghi loại lỗi STT (`rejected`, `invalid`, `timeout`, `cancelled`, `error`) và mã HTTP; không ghi âm thanh, bản chép lời, cookie, khóa hay thông điệp nhà cung cấp.
- Nội dung học tập chỉ là dữ liệu giả cho tới khi điều kiện sao lưu (#13) và điều khoản dữ liệu của gói miễn phí được xác minh. Từ CHAKRA-29, production có thể bật Gemini; người vận hành phải xác nhận điều khoản dữ liệu trước khi dùng dữ liệu thật (xem README mục triển khai).

## Giới hạn đã biết và chưa kiểm chứng

- **Đã thử Gemini thật ngày 26/10/2026** bằng âm thanh mẫu công khai (không phải giọng người dùng): `gemini-2.5-flash` chép đúng đoạn hội thoại mẫu dài 34 giây trong khoảng 5,5 giây và LLM trả lời văn bản bình thường. Một lượt bị Gemini trả 429 do giới hạn tần suất; backend trả 429 và cho thử lại thay vì báo sai định dạng âm thanh.
- **Dòng 2.5 chỉ mở cho project đã dùng trước đó**: `gemini-2.5-flash` và `gemini-2.5-flash-lite` trả 404 với project mới. Từ CHAKRA-29, mặc định chuyển sang `gemini-3.5-flash-lite`; model này đã được xác nhận hỗ trợ audio nhưng chưa gọi thật với giọng người dùng.
- **`gemini-3.5-transcribe`** trả bản chép lời ở `audioTranscription.text` và từ chối `systemInstruction`; adapter hiện chưa hỗ trợ dạng phản hồi này, nên chưa dùng dù tốc độ tốt hơn.
- **Chưa thử trên điện thoại thật qua HTTPS** (AC-05). Cần triển khai HTTPS/VPS và thiết bị thật để kiểm tra quyền micro, hủy, mất mạng và gửi lại.
- **Thời lượng không được xác minh độc lập:** client khai báo `X-Audio-Seconds`; file cố ý mã hóa bitrate rất thấp có thể dài hơn 120 giây trong giới hạn 5 MB. Hạn mức theo lượt và tài khoản riêng giới hạn mức độ ảnh hưởng nhưng không thay thế kiểm tra media thật.
- **Model 3.x có thể khác nhau về thinking/audio theo khóa**; nếu khóa không truy cập được model mặc định, đổi `STT_MODEL` sang model 3.x mà khóa có quyền và kiểm tra lại.
- **Safari/`audio/mp4`** chưa được kiểm chứng thực tế; nếu Gemini từ chối MIME này, cần chuyển đổi định dạng ở backend hoặc trình duyệt.
- `packages/shared` không biết cấu hình STT; web đang cố định 120 giây. Nếu đổi `STT_MAX_SECONDS`, phải đổi cả `MAX_AUDIO_SECONDS` trong web và kiểm tra lại.
- Từ CHAKRA-29 (31/10/2026), `compose.prod.yaml` truyền `STT_PROVIDER=gemini` và `GEMINI_API_KEY` (đọc từ `.env` trên VPS) vào container API; thiếu khóa thì Compose dừng trước khi thay container. Production mặc định `STT_MODEL=gemini-3.5-flash-lite`; dòng 2.5 chỉ mở cho project đã dùng trước đó nên không dùng cho khóa mới. Khóa vẫn không nằm trong repo, ảnh Docker hay gói web.
