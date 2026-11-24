-- CHAKRA-149: mức CEFR thuộc buổi luyện thay cho độ khó thủ công và tự điều chỉnh.
-- Cột NOT NULL với CHECK A1/A2/B1; buổi cũ suy mức từ chủ đề đã lưu.
-- Migration này xóa dữ liệu độ khó cũ và không hoàn tác được.

ALTER TABLE "conversations" ADD COLUMN "level" TEXT;

UPDATE "conversations" SET "level" = CASE
    WHEN "topic" IN ('your-hometown', 'ordering-coffee', 'travel-plans') THEN 'A2'
    WHEN "topic" IN ('work-and-study', 'hobbies') THEN 'B1'
    WHEN "topic" IN ('morning-routines', 'food-and-drinks', 'weekend-plans') THEN 'A1'
    -- Chủ đề NULL (dữ liệu trước CHAKRA-35) hoặc mã lạ: mức thấp nhất.
    ELSE 'A1'
END;

ALTER TABLE "conversations" ALTER COLUMN "level" SET NOT NULL;

ALTER TABLE "conversations"
    ADD CONSTRAINT "conversations_level_check" CHECK ("level" IN ('A1', 'A2', 'B1'));

-- Bỏ độ khó thủ công và mốc tạm dừng tự điều chỉnh (CHAKRA-120, CHAKRA-131).
ALTER TABLE "conversations" DROP CONSTRAINT IF EXISTS "conversations_difficulty_check";
ALTER TABLE "conversations" DROP COLUMN "difficulty";
ALTER TABLE "conversations" DROP COLUMN "auto_difficulty_hold_until";

-- Bỏ tùy chọn cấp người dùng của tính năng tự điều chỉnh.
ALTER TABLE "users" DROP COLUMN "auto_difficulty";

COMMENT ON COLUMN "conversations"."level"
    IS 'Mức CEFR A1/A2/B1 của buổi; buổi mới lấy từ chủ đề và chỉ đổi trong buổi hiện tại';
