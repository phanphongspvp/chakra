---
name: chakra-writing-skills
description: Dùng khi thêm skill mới, sửa quy trình agent trong .agents/skills hoặc đóng lỗ hổng khi agent làm sai; chỉ sửa khi có bằng chứng agent làm sai.
argument-hint: "[tên skill hoặc quy trình cần sửa]"
---

# Viết và sửa skill

**Nguyên tắc:** chỉ thêm skill khi có bằng chứng agent làm sai hoặc bỏ sót việc mà quy tắc hiện có chưa chặn. Muốn chặn bằng máy thì sửa `scripts/check-agent-workflow.mjs`; muốn hướng dẫn phán đoán thì mới viết skill.

**Đầu vào:** hành vi sai quan sát được, skill/quy tắc hiện có, issue hoặc góp ý đã được người dùng đồng ý theo [AGENTS.md](../../../AGENTS.md).

1. **Chọn đúng nơi sửa.** Quy tắc chung cho mọi việc thuộc `AGENTS.md` hoặc `.claude/rules/`. Quy trình một loại việc thuộc skill. Ràng buộc kiểm tra được bằng máy thuộc script. Không lặp lại nội dung đã có; dẫn liên kết tới nguồn.
2. **Dựng tình huống kiểm chứng (RED).** Viết một yêu cầu ngắn khiến agent dễ làm sai, kèm tiêu chí đạt. Chạy trong phiên mới hoặc agent phụ không có skill mới; ghi lại hành vi sai thực tế và câu giải thích agent dùng. Không có bằng chứng sai thì không thêm skill.
3. **Viết bản tối thiểu (GREEN).** `name` khớp thư mục; `description` một dòng nêu đúng lúc dùng, không tóm tắt các bước (agent sẽ làm theo bản tóm tắt và bỏ qua thân skill); thân skill ngắn, dùng động từ chỉ việc, nêu thứ tự, đầu ra và trường hợp lỗi. Chỉ thêm quy tắc giải quyết đúng hành vi sai đã ghi; không thêm lời khuyên chung. Chọn dạng quy tắc theo kiểu lỗi ở bước 2: biết luật mà vẫn vi phạm → lệnh cấm kèm các lý do agent đã viện ra và câu bác; đầu ra sai hình dạng → mẫu đầu ra theo thứ tự; bỏ sót phần bắt buộc → ô bắt buộc trong mẫu đầu ra đang dùng; phụ thuộc điều kiện → câu điều kiện theo dấu hiệu quan sát được. Không viết ngoại lệ mơ hồ kiểu “trừ khi cần thiết”.
4. **Kiểm chứng.** Chạy `pnpm check:agents`; chạy lại tình huống ở bước 2 trong phiên mới và đối chiếu tiêu chí đạt. Nếu agent vẫn lách, ghi lại lý do, sửa đúng chỗ và kiểm lại. Kiểm tra tĩnh không thay thế kiểm chứng hành vi.
5. **Nối đủ dây.** Khi thêm skill: tạo lệnh OpenCode trong `.opencode/commands/<tên>.md`, thêm tên vào `skillNames` trong `scripts/check-agent-workflow.mjs`, cập nhật [AGENTS.md](../../../AGENTS.md), [hướng dẫn issue](../../../docs/issues/README.md) và [README](../../../README.md). Giữ `.claude/skills` là symlink tới `.agents/skills`.
6. **Ghi bằng chứng.** Giữ kết quả kiểm chứng trong ngữ cảnh phiên và cập nhật issue ở bước cuối theo AGENTS.md; không tạo báo cáo Markdown cục bộ. Chỉ sửa skill sau khi người dùng đồng ý, trừ khi người dùng yêu cầu trực tiếp.

**Đầu ra:** thay đổi skill tối thiểu, tình huống kiểm chứng trước/sau, kết quả `pnpm check:agents` và danh sách file đã nối.

**Khi lỗi:** không kiểm chứng được hành vi thì ghi rõ giới hạn, không tuyên bố skill đã hiệu quả. Không sửa skill để hợp thức hóa một lần làm sai hoặc để né kiểm tra. Nếu quy tắc mâu thuẫn nhau, nêu mâu thuẫn và đề xuất nguồn đúng trước khi sửa.
