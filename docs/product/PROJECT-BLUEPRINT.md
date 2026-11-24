# Thiết kế tổng thể dự án — AI Speaking Companion

**Phiên bản:** 1.0

**Trạng thái:** Thiết kế sản phẩm đã duyệt; chi tiết kỹ thuật chờ triển khai.

## Tầm nhìn

Ứng dụng AI đồng hành luyện nói, ưu tiên điện thoại, giúp người học tiếng Anh A1–A2 hướng tới B1 qua các buổi ngắn và dễ duy trì. Đồng thời dùng dự án để học kiến trúc phần mềm và vận hành VPS/DevOps. B1 là mục tiêu học tập, không phải cam kết hay kết luận suy ra từ điểm kinh nghiệm (XP).

## Các quyết định đã duyệt

### Trải nghiệm chính

- **2.1 Gợi ý chủ đề mỗi ngày:** đưa ra một chủ đề và cho phép đổi.
- **2.2 Nói theo lượt:** chạm để ghi âm, dừng/gửi, AI trả lời bằng giọng nói; không ép giới hạn thời gian suy nghĩ.
- **2.3 Góp ý cuối buổi:** tránh ngắt lời để sửa lỗi; sau buổi học, ưu tiên một điểm sửa có giá trị nhất.
- **2.4 Gợi ý tăng dần:** từ vựng → cấu trúc câu → câu trả lời mẫu; cho phép dịch câu hỏi.
- **2.5 Thời lượng linh hoạt:** mặc định 5 phút, có thể chọn 10/15 phút; người học được dừng sớm hoặc tiếp tục.

### Tránh quá tải và bỏ cuộc

- **3.1 Dễ quay lại:** không mất tiến độ khi nghỉ; có buổi quay lại nhẹ nhàng khoảng 2 phút.
- **3.2 Kết hợp động lực:** đo mức luyện tập/tiến bộ kỹ năng và có phần thưởng nhỏ; XP không phải trình độ CEFR (khung trình độ ngôn ngữ).
- **3.3 Mức CEFR theo buổi và cho phép lựa chọn:** buổi mới bắt đầu ở mức của chủ đề (A1/A2/B1); người học chọn lại mức A1/A2/B1 cho buổi đang luyện và có nút Đổi chủ đề. Mức chỉ thuộc buổi, không ghi nhớ theo tài khoản.
- **3.4 Nhắc học nhẹ nhàng:** mặc định tắt, chỉ bật khi đồng ý, có thể tùy chỉnh và không gửi dồn dập; triển khai sau MVP.

### MVP — phiên bản tối thiểu có thể sử dụng

- **4.1 Hoàn thành vòng học:** chủ đề → luyện nói → gợi ý → kết thúc → góp ý → lưu.
- **4.2 Sẵn sàng cho nhiều người dùng riêng tư:** dữ liệu tách theo người dùng, có đăng nhập. Đăng ký công khai bằng email `@gmail.com`: xác minh mã OTP rồi đặt mật khẩu, hoặc Google (CHAKRA-148, [ADR-013](../decisions/ADR-013-public-registration.md)); tài khoản do CLI cấp vẫn dùng được cho người dùng cũ.
- **4.3 Lịch sử có ích:** lưu bản chép lời dạng văn bản, điểm sửa, ghi chú học tập và tiến bộ; mặc định không lưu âm thanh gốc lâu dài.
- **4.4 PWA ưu tiên điện thoại:** web thích ứng với màn hình, hỗ trợ cài đặt trong MVP; một số tính năng phụ thuộc trình duyệt và AI cần mạng.

### Kiến trúc AI

- **5.1 Xử lý nối tiếp:** nhận dạng giọng nói thành chữ (STT) → mô hình ngôn ngữ (LLM) → chuyển chữ thành giọng nói (TTS).
- **5.2 Tách nhà cung cấp:** giao diện STT/LLM/TTS độc lập; bắt đầu bằng API OpenAI bên ngoài, không tự chạy mô hình trên máy chủ.
- **5.3 Bộ nhớ có cấu trúc:** PostgreSQL lưu lịch sử; bộ tạo ngữ cảnh chọn các lượt gần đây, hồ sơ và ghi chú liên quan.
- **5.4 Độ tin cậy vừa đủ:** giới hạn thời gian chờ, số lần thử lại, chống xử lý trùng cho từng lượt, giới hạn chi phí API và phục hồi một phần khi lỗi.

### Hạ tầng

- **6.1 Một VPS:** RAM 2 GB / ổ đĩa 40 GB; Docker Compose; Caddy phục vụ PWA và chuyển tiếp yêu cầu tới Fastify; PostgreSQL chỉ truy cập nội bộ.
- **6.2 GitHub Actions và VPS (cập nhật CHAKRA-25):** GitHub Actions kiểm tra mã và xác minh nguồn phát hành (PR đã gộp vào nhánh production); VPS tự build ảnh production từ mã nguồn `release-prd` và triển khai; chi tiết ở [ADR-008](../decisions/ADR-008-automatic-production-deploy.md). Giữ nhãn phiên bản ảnh cố định để quay lại bản cũ.
- **6.3 Vận hành gọn:** giám sát hoạt động, cảnh báo Telegram, sao lưu cơ sở dữ liệu có mã hóa ở nơi khác và diễn tập khôi phục.
- **6.4 Nhiều lớp bảo vệ:** khóa SSH, tường lửa, TLS, phân quyền, hạn mức sử dụng, cơ sở dữ liệu riêng, bảo vệ bí mật và chỉ cấp quyền cần thiết.

> **Định hướng đã duyệt (CHAKRA-59):** chuyển web tĩnh sang Cloudflare Pages, API dùng Prisma, PostgreSQL sang Supabase managed và Cloudflare quản lý DNS/TLS/WAF/cache. Chi tiết, thứ tự giai đoạn và các quyết định bị thay thế ở [ADR-009](../decisions/ADR-009-cloudflare-supabase-prisma.md). Giai đoạn 1–3 đã deploy production: API Prisma, database Supabase, web ở Cloudflare Pages; Caddy chỉ reverse proxy API. Các mục 6.1–6.4 vẫn mô tả hệ thống production đang chạy.

### Cách phát triển

- **7.1 Làm từng phần xuyên suốt:** mỗi phần bàn giao chạy được từ đầu đến cuối, bắt đầu bằng bộ khung web/API.
- **7.2 AI làm theo đặc tả:** yêu cầu → đặc tả gọn → GitHub issue → agent viết mã → kiểm thử/review → người dùng gộp PR.
- **7.3 Kiểm thử theo rủi ro:** kiểm thử đơn vị, tích hợp, kiểm tra nhanh trên trình duyệt với AI giả lập, đánh giá mô hình thật riêng và thử âm thanh trên thiết bị thật.
- **7.4 Hai cách đánh giá:** điều kiện phát hành về kỹ thuật và đợt dùng thử học tập 14 ngày, hướng tới khoảng 8 buổi nhưng không tạo áp lực phạt.

## Các mốc bàn giao

| Mốc | Kết quả |
| --- | --- |
| M1 — Bộ khung chạy được | Nền tảng web/API chạy được; đăng nhập riêng và cơ sở dữ liệu ở các issue M1 sau; phát hành trên VPS qua HTTPS |
| M2 — Hội thoại giọng nói đầu tiên | Nhiều lượt STT → LLM → TTS |
| M3 — MVP học tập dùng được | Chủ đề, gợi ý, buổi học, góp ý và lịch sử được lưu |
| M4 — Cá nhân hóa học tập | Bộ nhớ có cấu trúc và mức CEFR A1/A2/B1 do người học chọn cho từng buổi |
| M5 — Sẵn sàng vận hành | Tăng cường vận hành, kiểm chứng khôi phục và giám sát; phải có bảo mật/sao lưu cơ bản trước lần sử dụng thật đầu tiên |

## Không nằm trong MVP ban đầu

Hội thoại giọng nói thời gian thực; AI hoạt động không cần mạng; hệ thống trò chơi/phần thưởng phức tạp; nhắc học Telegram theo lịch; cơ sở dữ liệu vector; Kubernetes; hàng đợi riêng; chứng nhận CEFR nâng cao.

## Tiêu chí thành công

**Kỹ thuật:** dữ liệu người dùng được bảo vệ; vòng học hoàn chỉnh; kiểm soát chi phí/lỗi API; kiểm tra giọng nói trên thiết bị thật; CI đạt; dịch vụ HTTPS có giám sát; khôi phục từ bản sao lưu ngoài máy chủ đã được kiểm chứng.

**Dùng thử học tập:** đánh giá độ dễ bắt đầu, động lực, sự tự tin khi nói và mức hữu ích của góp ý. Không dùng đợt thử 14 ngày để kết luận đã đạt B1.
