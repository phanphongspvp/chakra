# Phát giọng nói cho câu trả lời — CHAKRA-18

Tài liệu này mô tả hợp đồng API, trạng thái và giới hạn của phần đọc câu trả lời bằng giọng nói. Quyết định cấu hình và đánh đổi nằm ở [ADR-007](../decisions/ADR-007-gemini-tts.md).

## Luồng

1. Người dùng gửi văn bản hoặc ghi âm; lượt được lưu với trạng thái `replied` và câu trả lời văn bản (CHAKRA-15/16/17).
2. Giao diện hiện câu trả lời văn bản ngay, kèm nút **Phát**.
3. Bấm **Phát** → `POST /conversations/:sessionId/turns/:turnId/speech`. Backend kiểm tra chủ sở hữu, dùng lại file còn hạn nếu có, nếu không thì giữ chỗ hạn mức rồi gọi lớp TTS (Gemini Interactions API trả WAV, hoặc PCM thô được đóng gói WAV).
4. Backend trả `audio/wav`; giao diện phát bằng đúng thao tác người dùng nên không phụ thuộc quyền tự phát của trình duyệt.
5. **Dừng** chỉ tạm dừng phát; **Phát lại** dùng lại âm thanh đã tải trong phiên, sau đó dùng file còn hạn ở máy chủ, nên không gọi nhà cung cấp lần hai.

TTS không bao giờ chạy lại STT hoặc LLM và không tạo lượt mới. Câu trả lời văn bản luôn hiển thị, kể cả khi TTS lỗi.

## Hợp đồng

| Phương thức và đường dẫn | Điều kiện | Kết quả |
| --- | --- | --- |
| `POST /conversations/:sessionId/turns/:turnId/speech` | Cookie phiên, `Origin` đúng, body JSON rỗng `{}` | `200` với `Content-Type: audio/wav`; `X-Speech-Cache: hit` khi dùng file có sẵn, `miss` khi vừa tạo |

Chỉ nhận lượt thuộc đúng người dùng và có trạng thái `replied`. Lỗi dùng mã trạng thái, không trả nội dung học tập trong thông báo:

| Mã | Ý nghĩa | Xử lý ở giao diện |
| --- | --- | --- |
| 400 | Mã lượt/buổi hoặc body không hợp lệ | Báo lỗi chung |
| 401 | Chưa đăng nhập hoặc phiên hết hạn | Yêu cầu đăng nhập lại |
| 403 | `Origin` không đúng | Báo lỗi chung |
| 404 | Không có lượt thuộc người dùng | Báo lỗi chung |
| 409 | Lượt chưa có câu trả lời, hoặc đang tạo giọng nói | Chờ rồi bấm Phát lại; văn bản vẫn đọc được |
| 410 | Âm thanh đã bị dọn (file mất trước hạn) | Bấm Phát để tạo lại |
| 429 | Hết hạn mức TTS hoặc nhà cung cấp giới hạn tần suất | Đọc văn bản, thử lại sau |
| 502 | TTS bị từ chối/không dùng được, hoặc kết quả chưa xác định | Đọc văn bản; lượt `unknown` không được gọi lại |
| 503 | Yêu cầu bị hủy hoặc không lưu được âm thanh | Bấm Phát lại |

## Trạng thái trong `tts_usage`

| Trạng thái | Nghĩa | Được gọi lại? |
| --- | --- | --- |
| `reserved` | Đang gọi TTS, hoặc tiến trình dừng giữa chừng | Không (409 khi đang xử lý) |
| `done` | Có file âm thanh và hạn giữ | Dùng lại file, hết hạn thì tạo mới |
| `failed` | Nhà cung cấp từ chối rõ ràng, hoặc file mất trước hạn | Có, khi người dùng bấm Phát |
| `unknown` | Hết giờ/mất mạng/5xx, chưa rõ đã tính phí | **Không**, để tránh phí hai lần |

Bảng chỉ lưu `user_id`, mã buổi/lượt, ngày, trạng thái, số ký tự, tên file và hạn giữ; không lưu nội dung hay âm thanh.

## Giới hạn và dọn dẹp

- Tối đa **400 ký tự** mỗi lần đọc; câu trả lời dài hơn chỉ đọc phần đầu, cắt tại ranh giới từ.
- Timeout **20 giây**, không tự thử lại. `TTS_RETENTION_HOURS` mặc định **24 giờ**.
- Hạn mức **40 lượt/người/ngày** và **200 lượt/ngày** toàn hệ thống (UTC), giữ chỗ trước khi gọi nên gửi đồng thời hoặc khởi động lại không làm hạn mức bị đánh giá thấp.
- File nằm trong `os.tmpdir()/chakra-tts`, tên ngẫu nhiên, quyền 0600 (thư mục 0700). Khi khởi động và mỗi 5 phút, file quá hạn bị xóa; thư mục tạm của hệ điều hành có thể bị dọn khi khởi động lại.
- Log chỉ ghi loại lỗi TTS và mã HTTP; không ghi văn bản, âm thanh, cookie hay khóa.

## Kiểm chứng

- Kiểm thử đơn vị: đóng gói WAV, tiếng bíp của bản giả lập, đọc MIME/tần số mẫu, adapter Gemini với `fetch` giả, kho file (đường dẫn lạ, quét hạn), cắt văn bản.
- Kiểm thử tích hợp PostgreSQL: 3 lượt STT → LLM → TTS, phát lại dùng cache, chặn người lạ/chưa đăng nhập/sai `Origin`, lượt chưa có câu trả lời, từ chối/429/timeout, hạn mức, hết hạn và mất file, không gọi lại STT/LLM, log không lộ nội dung.
- Đã kiểm chứng Gemini TTS thật ngày 29/10/2026 trên máy: WAV 24 kHz/mono/16 bit, 9,04 giây cho câu trả lời 96 ký tự, trình duyệt phát bình thường. Chưa kiểm chứng: nhiều giọng/giọng khác nhau, độ trễ, điện thoại thật qua HTTPS.
