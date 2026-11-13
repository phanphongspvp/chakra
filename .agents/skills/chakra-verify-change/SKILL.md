---
name: chakra-verify-change
description: Dùng khi cần kiểm chứng một thay đổi trong AI Speaking Companion, độc lập hoặc trước review và bàn giao issue/sửa lỗi; không ghi đạt khi chưa chạy lệnh.
allowed-tools: Bash(pnpm lint), Bash(pnpm typecheck), Bash(pnpm test), Bash(pnpm build), Bash(pnpm check:agents), Bash(pnpm check:ui)
---

# Kiểm chứng thay đổi

**Đầu vào:** diff, tiêu chí nghiệm thu của issue GitHub hiện tại theo [hướng dẫn](../../../docs/issues/README.md) và ghi chú trong phiên. Quy tắc kiểm thử/bảo mật ở [AGENTS.md](../../../AGENTS.md).

1. Kiểm tra môi trường và phụ thuộc theo [README](../../../README.md); không đọc/in bí mật để chẩn đoán. Với thay đổi quy trình agent, chạy thêm `pnpm check:agents`.
2. Từ gốc repo, chạy đủ `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`. Ghi chính xác lệnh, mã thoát, kết quả và số kiểm thử thực tế (nêu riêng từng bộ). Cài đặt/build trước đó không thay thế kiểm tra trên trạng thái cuối.
3. Chọn kiểm tra bổ sung từ AC và rủi ro: API bằng `inject`/kết nối thật khi phù hợp; giao diện bằng `pnpm check:ui` khi thay đổi giao diện, sau đó kiểm tra tay ở 320/390/1280 cho trạng thái lỗi và phục hồi, console error, request 4xx/5xx, focus bàn phím, skip link và `aria-current`. `check:ui` quét 5 màn hình Đăng nhập, Trang chủ, Luyện tập, Lịch sử, Hồ sơ ở 320/390/1280, gồm trạng thái rỗng, lỗi tải, ngoại tuyến, lượt gửi lỗi, nhận xét và ghi âm, nhưng không thay thế phần kiểm tra tay: focus bàn phím, `prefers-reduced-motion`, zoom 200%, i18n và micro/âm thanh thật. Quét bảo mật/quyền riêng tư trong diff/ảnh chụp: không có token, `.env`, cookie, audio/bản chép lời thật hoặc log dữ liệu người dùng; ảnh dùng dữ liệu giả. Không thay giao diện/API trong issue thì ghi không áp dụng, tránh chạy kiểm tra không liên quan. Kiểm thử thường dùng phản hồi giả lập, không gọi AI có tính phí.
4. Với skill: kiểm tra khai báo/tham chiếu bằng lệnh gốc, khả năng nhận diện trong phiên Codex mới và chạy thử tình huống thành công/lỗi theo issue. Kiểm tra tĩnh không chứng minh hành vi hay quyền truy cập GitHub thật.
5. Giữ kết quả trong ngữ cảnh phiên để đưa vào bước cập nhật issue cuối theo AGENTS.md, không tạo file báo cáo hay tự cập nhật GitHub giữa chừng. Nếu đây là yêu cầu kiểm chứng độc lập, thực hiện cập nhật issue ở cuối lần kiểm chứng; nếu là bước con của triển khai/sửa lỗi, chuyển bằng chứng cho luồng đó. Ghi môi trường, phần chưa kiểm chứng và lỗi chặn nghiệm thu. Ảnh giao diện chỉ cần khi có thay đổi đáng kể, không chứa dữ liệu riêng tư.

**Đầu ra:** bảng lệnh/kết quả, số kiểm thử, bằng chứng AC, phần chưa kiểm chứng và kết luận có thể chuyển sang review hay đang bị chặn. Review của AI và kiểm chứng không phải phê duyệt của người dùng.

**Khi lỗi:** phân biệt lỗi mã và lỗi môi trường; giữ nguyên trích dẫn lỗi cần đối chiếu, giải thích tiếng Việt và che bí mật. Sửa phần trong phạm vi, chạy lại kiểm tra bị ảnh hưởng; lỗi chưa rõ nguyên nhân thì dùng [chakra-systematic-debug](../chakra-systematic-debug/SKILL.md). Không ghi đạt nếu chưa chạy hoặc bỏ qua lệnh bắt buộc. Chỉ chuyển bước khi không còn lỗi ngăn nghiệm thu.

**Dấu hiệu dừng:** “đã chạy trước đó”, “chắc là đạt”, “chỉ thiếu một lệnh” hoặc “review của AI là đủ” — chạy lại trên trạng thái cuối trước khi kết luận.
