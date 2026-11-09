-- CHAKRA-38: ghi chú học tập cho từng buổi, do người dùng tự nhập.
-- Mỗi buổi có tối đa một ghi chú; quyền sở hữu kiểm tra qua conversations.
CREATE TABLE "conversation_notes" (
    "session_id" UUID NOT NULL,
    "content" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "conversation_notes_pkey" PRIMARY KEY ("session_id"),
    CONSTRAINT "conversation_notes_content_check" CHECK (
        char_length("content") BETWEEN 1 AND 2000 AND "content" = btrim("content")
    )
);

ALTER TABLE "conversation_notes"
    ADD CONSTRAINT "conversation_notes_session_id_fkey"
    FOREIGN KEY ("session_id") REFERENCES "conversations"("id") ON DELETE CASCADE ON UPDATE NO ACTION;
