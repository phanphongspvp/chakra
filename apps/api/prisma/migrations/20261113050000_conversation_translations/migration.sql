-- CHAKRA-119: bản dịch tiếng Việt của câu AI (blueprint 2.4), lưu theo đúng lượt để mở lại buổi
-- không phải gọi LLM lần nữa. Không lưu câu gốc; câu gốc vẫn ở conversation_turns.
-- Trạng thái giống tts_usage: reserved → done | failed | unknown. Hạn mức dùng chung llm_usage.
CREATE TABLE "conversation_translations" (
    "session_id" UUID NOT NULL,
    "turn_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "status" TEXT NOT NULL,
    "reason" TEXT,
    "text" TEXT,
    "reserved_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "conversation_translations_pkey" PRIMARY KEY ("session_id", "turn_id"),
    CONSTRAINT "conversation_translations_status_check" CHECK ("status" IN ('reserved', 'done', 'failed', 'unknown')),
    CONSTRAINT "conversation_translations_reason_check" CHECK (
        ("status" = 'reserved' AND "reason" IS NULL)
        OR ("status" = 'done' AND "reason" IS NULL)
        OR ("status" = 'failed' AND "reason" = 'provider')
        OR ("status" = 'unknown' AND "reason" IN ('timeout', 'invalid', 'error'))
    ),
    CONSTRAINT "conversation_translations_text_check" CHECK (
        ("status" = 'done' AND "text" IS NOT NULL AND length(btrim("text")) BETWEEN 1 AND 3000)
        OR ("status" <> 'done' AND "text" IS NULL)
    )
);

ALTER TABLE "conversation_translations"
    ADD CONSTRAINT "conversation_translations_session_id_fkey"
    FOREIGN KEY ("session_id") REFERENCES "conversations"("id") ON DELETE CASCADE ON UPDATE NO ACTION;
-- Bản dịch phải trỏ đúng một lượt có thật; xóa lượt (hoặc buổi) thì bản dịch đi theo.
ALTER TABLE "conversation_translations"
    ADD CONSTRAINT "conversation_translations_session_id_turn_id_fkey"
    FOREIGN KEY ("session_id", "turn_id") REFERENCES "conversation_turns"("session_id", "turn_id")
    ON DELETE CASCADE ON UPDATE NO ACTION;
ALTER TABLE "conversation_translations"
    ADD CONSTRAINT "conversation_translations_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;
