---
name: verify-change
description: Kiểm chứng thay đổi trong AI Speaking Companion bằng bốn lệnh gốc, kiểm tra theo rủi ro và báo cáo bằng chứng trung thực; dùng độc lập hoặc trước review và bàn giao issue/sửa lỗi.
---

# Kiểm chứng thay đổi

**Đầu vào:** diff, tiêu chí nghiệm thu và bảng AC của issue hiện tại theo [sổ công việc](../../../docs/issues/README.md). Quy tắc kiểm thử/bảo mật ở [AGENTS.md](../../../AGENTS.md).

1. Kiểm tra môi trường và phụ thuộc theo [README](../../../README.md); không đọc/in bí mật để chẩn đoán. Với thay đổi quy trình agent, chạy thêm `pnpm check:agents`.
2. Từ gốc repo, chạy đủ `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`. Ghi chính xác lệnh, mã thoát, kết quả và số kiểm thử thực tế (nêu riêng từng bộ). Cài đặt/build trước đó không thay thế kiểm tra trên trạng thái cuối.
3. Chọn kiểm tra bổ sung từ AC và rủi ro: API bằng `inject`/kết nối thật khi phù hợp; giao diện bằng trình duyệt ở màn hình điện thoại/máy tính, trạng thái lỗi và phục hồi. Không thay giao diện/API trong issue thì ghi không áp dụng, tránh chạy kiểm tra không liên quan. Kiểm thử thường dùng phản hồi giả lập, không gọi AI có tính phí.
4. Với skill: kiểm tra khai báo/tham chiếu bằng lệnh gốc, khả năng nhận diện trong phiên Codex mới và chạy thử tình huống thành công/lỗi theo đặc tả issue. Kiểm tra tĩnh không chứng minh hành vi hay quyền truy cập GitHub thật.
5. Cập nhật bảng AC và bằng chứng vào đặc tả hiện tại hoặc PR theo [mẫu PR](../../../.github/pull_request_template.md). Ghi môi trường, phần chưa kiểm chứng và lỗi chặn nghiệm thu. Ảnh giao diện chỉ cần khi có thay đổi đáng kể, không chứa dữ liệu riêng tư.

**Đầu ra:** bảng lệnh/kết quả, số kiểm thử, bằng chứng AC, phần chưa kiểm chứng và kết luận có thể chuyển sang review hay đang bị chặn. Review của AI và kiểm chứng không phải phê duyệt của người dùng.

**Khi lỗi:** phân biệt lỗi mã và lỗi môi trường; giữ nguyên trích dẫn lỗi cần đối chiếu, giải thích tiếng Việt và che bí mật. Sửa phần trong phạm vi, chạy lại kiểm tra bị ảnh hưởng; không ghi đạt nếu chưa chạy hoặc bỏ qua lệnh bắt buộc. Chỉ chuyển bước khi không còn lỗi ngăn nghiệm thu.
