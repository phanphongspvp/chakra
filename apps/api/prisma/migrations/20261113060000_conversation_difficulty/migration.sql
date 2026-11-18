-- CHAKRA-120: mức độ khó do người học tự chọn trong buổi luyện (blueprint 3.3).
-- Cột nullable để buổi cũ không phải sửa dữ liệu; API coi NULL là 'standard'.
ALTER TABLE "conversations" ADD COLUMN "difficulty" TEXT;

ALTER TABLE "conversations"
    ADD CONSTRAINT "conversations_difficulty_check" CHECK (
        "difficulty" IS NULL OR "difficulty" IN ('easier', 'standard', 'harder')
    );
