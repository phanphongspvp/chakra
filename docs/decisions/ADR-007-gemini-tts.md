# ADR-007 — Tạo giọng nói bằng Gemini và giữ âm thanh tạm

**Trạng thái:** Đề xuất triển khai cho CHAKRA-18, chờ review. Trong phiên làm việc, người dùng chọn **Gemini TTS** thay vì OpenAI TTS, chấp nhận tối đa **400 ký tự** mỗi lượt đọc, timeout **20 giây**, **40 lượt/người/ngày** và **200 lượt/ngày** toàn hệ thống, giữ file âm thanh đầu ra **24 giờ** rồi tự dọn. Model/giọng và chất lượng giọng đọc thật vẫn cần review/kiểm tra bằng khóa thật.

## Bối cảnh

Issue #18 yêu cầu thống nhất model/giọng TTS, định dạng phát, giới hạn đầu vào, timeout và ngân sách trước khi triển khai. Blueprint 5.2 ghi “bắt đầu bằng API OpenAI”; ADR-005 và ADR-006 đã chuyển LLM/STT sang Gemini để dùng chung một khóa, gói miễn phí. Người dùng chọn Gemini TTS để không phát sinh khóa/chi phí mới.

Tài liệu Gemini (xem ngày 29/10/2026) đã chuyển TTS sang **Interactions API** (`POST /v1beta/interactions`) với các model `gemini-3.8-flash-tts` và `gemini-3.8-flash-lite-tts`; yêu cầu không stream trả **WAV hoàn chỉnh** (`audio/wav`) mặc định. Adapter vì vậy gọi Interactions API và chỉ bọc header WAV khi nhà cung cấp trả PCM thô. Model 2.5/3.1 cũ dùng `generateContent` nên **không** dùng adapter này.

## Phương án

- **Nhà cung cấp:** Gemini qua REST Interactions API, gọi bằng `fetch` (không thêm SDK) trong `apps/api/src/tts/gemini-provider.ts`. Giao diện `TtsProvider` giữ nhà cung cấp tách biệt; `TTS_PROVIDER=fake` là mặc định, trả một tiếng bíp ngắn để kiểm tra loa/luồng phát và là thứ duy nhất CI/kiểm thử dùng.
- **Model/giọng:** `TTS_MODEL` mặc định `gemini-3.8-flash-lite-tts` (đọc câu trả lời ngắn, chi phí thấp; đổi sang `gemini-3.8-flash-tts` nếu cần chất lượng cao hơn), `TTS_VOICE` mặc định `Kore`; đổi bằng biến môi trường mà không sửa nghiệp vụ. Đã thử **một lần** với khóa thật (xem mục Giới hạn đã biết); chất lượng trên nhiều câu và nhiều giọng vẫn cần review.
- **Khóa:** `GEMINI_API_KEY` chỉ ở backend, đi qua header `x-goog-api-key`; không nằm trong URL, log, thông báo lỗi hay gói web. API không khởi động nếu `TTS_PROVIDER=gemini` mà thiếu khóa.
- **Chỉ dẫn:** đọc đúng văn bản đã lưu, không thêm/bớt nội dung. Không dùng TTS để sửa lỗi hay thêm lời khuyên.
- **Định dạng:** phản hồi không stream thường đã là WAV 24 kHz/16 bit/mono nên trả nguyên; nếu là PCM thô (`audio/l16`) thì đóng gói WAV (`apps/api/src/tts/wav.ts`), dùng `rate=` trong MIME nếu có. Web luôn nhận `audio/wav`.
- **Đầu vào:** chỉ đọc phần đầu câu trả lời tối đa `TTS_MAX_CHARS` ký tự, cắt tại ranh giới từ. Câu trả lời văn bản đầy đủ vẫn được lưu và hiển thị.
- **Timeout:** 20 giây; hết giờ hủy lời gọi và **không tự thử lại**.
- **Hạn mức:** đếm **số lần gọi** TTS (cột `attempts`, gồm cả lần thử lại) theo ngày UTC, giữ chỗ trong `tts_usage` trước khi gọi (khóa advisory nhóm 4), cùng cách với `llm_usage`/`stt_usage`.
- **Giữ âm thanh:** file WAV tạm trong `os.tmpdir()/chakra-tts` (thư mục 0700, file 0600), tên ngẫu nhiên; hạn `TTS_RETENTION_HOURS` (24) tính từ lúc tạo. Hết hạn thì lần bấm Phát sau tạo lại. Không lưu âm thanh trong Git, cơ sở dữ liệu hay log.

## Giá trị cấu hình (đổi bằng biến môi trường)

| Biến | Mặc định | Ý nghĩa |
| --- | --- | --- |
| `TTS_PROVIDER` | `fake` | `fake` hoặc `gemini` |
| `TTS_MODEL` | `gemini-3.8-flash-lite-tts` | Mã model Gemini TTS (Interactions API) |
| `TTS_VOICE` | `Kore` | Tên giọng dựng sẵn |
| `TTS_TIMEOUT_MS` | 20000 | Hết giờ mỗi lần gọi; không thử lại |
| `TTS_MAX_CHARS` | 400 | Số ký tự tối đa đưa vào một lần đọc |
| `TTS_RETENTION_HOURS` | 24 | Thời hạn giữ file âm thanh đầu ra |
| `TTS_USER_DAILY_REQUESTS` | 40 | Hạn mức lượt/người/ngày UTC |
| `TTS_GLOBAL_DAILY_REQUESTS` | 200 | Hạn mức lượt toàn hệ thống/ngày UTC |

`packages/shared` không phụ thuộc TTS; web chỉ nhận file `audio/wav` và không bao giờ thấy khóa.

## Chống trùng và phục hồi

- Lượt phải có trạng thái `replied` và câu trả lời đã lưu; TTS **không** gọi lại STT hoặc LLM và không tạo lượt mới.
- Khóa chính `(session_id, turn_id)` của `tts_usage` là nơi giữ chỗ và trạng thái; gửi đồng thời chỉ gọi nhà cung cấp một lần, lần còn lại nhận 409 khi lượt đang xử lý.
- Có file còn hạn → trả lại file, không gọi nhà cung cấp (header `X-Speech-Cache: hit`).
- Từ chối rõ ràng (4xx) ghi `failed` và cho thử lại; 429 trả 429 cho người dùng.
- Timeout, lỗi mạng, 5xx hoặc phản hồi không dùng được ghi `unknown`; **không** cho gọi lại cùng lượt để tránh tính phí lần hai. Người dùng vẫn đọc được câu trả lời văn bản.
- File đã có nhưng không đọc được (máy chủ khởi động lại) trả 410 và chuyển trạng thái để lần bấm Phát sau tạo lại.
- Giữ chỗ `reserved` cũ hơn **1 phút** (hoặc hai lần timeout nếu lớn hơn) coi như tiến trình đã dừng: lần bấm Phát sau được tạo lại, nên sự cố không khóa vĩnh viễn lượt đọc.
- Trình duyệt đóng kết nối **không** ngắt lời gọi TTS đã bắt đầu: lời gọi chạy tới hạn rồi lưu âm thanh để lần sau dùng lại, thay vì ghi `unknown` và mất lượt đọc. Yêu cầu bị hủy trước lúc giữ chỗ trả 503 và không gọi nhà cung cấp.

## Chi phí

Gói miễn phí hiện không quy đổi ra tiền; hệ thống chỉ đếm số lượt và giới hạn số ký tự mỗi lượt. Nếu chuyển sang gói trả phí, chi phí ước tính = số ký tự/ký tự đã dùng × đơn giá chính thức tại thời điểm đó (không ghi cứng đơn giá trong mã). Hạn mức của Google là lớp ngoài, không thay thế hạn mức của chúng ta.

## Quyền riêng tư và quyền truy cập

- Mọi truy vấn đều kèm `user_id` từ phiên; người B nhận 404 khi xin âm thanh của A.
- File âm thanh chứa nội dung câu trả lời của AI (không phải giọng người dùng); vẫn giữ tạm và dọn sau 24 giờ, không lưu lâu dài.
- Khi khởi động và mỗi 5 phút, file quá hạn bị quét xóa.
- Log chỉ ghi loại lỗi (`rejected`, `invalid`, `timeout`, `error`) và mã HTTP; không ghi văn bản, âm thanh, cookie hay khóa.

## Giới hạn đã biết và chưa kiểm chứng

- Bản giả lập chỉ trả tiếng bíp: đủ để kiểm tra phát/dừng/phát lại và loa, nhưng không có lời nói. Muốn nghe giọng thật phải đặt `TTS_PROVIDER=gemini` cùng khóa.
- **Đã thử Gemini TTS thật ngày 29/10/2026** trên máy phát triển với một câu trả lời dài 96 ký tự: nhận WAV 24 kHz/mono/16 bit dài **9,04 giây**, biên độ đỉnh 26.907, có thêm chunk `C2PA` (6.065 byte) do Gemini gắn; trình duyệt phát và đọc tiếng Anh bình thường. Model/giọng theo `TTS_MODEL` (mặc định `gemini-3.8-flash-lite-tts`) và `TTS_VOICE=Kore`; chất lượng trên nhiều câu và giọng khác vẫn cần review. Nếu khóa không có quyền với dòng 3.8, thử `gemini-3.8-flash-tts` hoặc model TTS khác cùng Interactions API.
- **Chưa đo độ trễ** từ lúc bấm Phát đến lúc có âm thanh; mới xác nhận âm thanh đúng độ dài và phát được.
- **Chưa thử trên điện thoại thật qua HTTPS** (AC-01). Cần triển khai HTTPS hoặc đường hầm tạm và thiết bị thật; issue này không cho phép thao tác VPS.
- **Chưa xác minh điều khoản dữ liệu gói miễn phí**; chỉ dùng nội dung luyện tập giả cho tới khi #13 và điều kiện dữ liệu được đáp ứng. Từ CHAKRA-29, production có thể bật Gemini; người vận hành phải xác nhận điều khoản dữ liệu trước khi dùng dữ liệu thật (xem README mục triển khai).
- Trình duyệt tự phát có thể bị chặn; sản phẩm dùng thao tác phát chủ động thay vì tự phát.
- Từ CHAKRA-29 (31/10/2026), `compose.prod.yaml` truyền `TTS_PROVIDER=gemini` và `GEMINI_API_KEY` (đọc từ `.env` trên VPS) vào container API; thiếu khóa thì Compose dừng trước khi thay container. Khóa vẫn không nằm trong repo, ảnh Docker hay gói web.
