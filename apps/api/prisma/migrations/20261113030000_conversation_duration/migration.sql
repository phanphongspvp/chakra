-- CHAKRA-118: thời lượng mục tiêu của buổi luyện theo blueprint 2.5 (5/10/15 phút).
-- Cột nullable để buổi cũ không phải sửa dữ liệu; API coi NULL là 5 phút.
-- CHECK constraint không biểu diễn được trong Prisma nên giữ ở đây như các bảng khác.
ALTER TABLE "conversations" ADD COLUMN "duration_minutes" INTEGER;

ALTER TABLE "conversations"
    ADD CONSTRAINT "conversations_duration_minutes_check" CHECK (
        "duration_minutes" IS NULL OR "duration_minutes" IN (5, 10, 15)
    );
