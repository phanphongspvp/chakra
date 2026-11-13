-- CHAKRA-121: buổi quay lại nhẹ sau thời gian nghỉ dùng mục tiêu 2 phút (blueprint 3.1).
-- Bộ chọn thời lượng thường vẫn chỉ 5/10/15; CHECK chỉ mở thêm 2 cho thẻ quay lại.
-- Cột vẫn nullable để buổi cũ không phải sửa dữ liệu; API coi NULL là 5 phút.
ALTER TABLE "conversations" DROP CONSTRAINT "conversations_duration_minutes_check";

ALTER TABLE "conversations"
    ADD CONSTRAINT "conversations_duration_minutes_check" CHECK (
        "duration_minutes" IS NULL OR "duration_minutes" IN (2, 5, 10, 15)
    );
