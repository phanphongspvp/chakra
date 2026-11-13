-- CHAKRA-96: âm thanh câu ví dụ của nhận xét cuối buổi (ADR-011).
-- Khóa theo buổi + request_id của nhận xét; ràng buộc giống tts_usage. Không lưu văn bản hay âm thanh.
CREATE TABLE "feedback_speech_usage" (
    "session_id" UUID NOT NULL,
    "request_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "day" DATE NOT NULL DEFAULT ((CURRENT_TIMESTAMP AT TIME ZONE 'UTC'::text))::date,
    "status" TEXT NOT NULL,
    "characters" INTEGER NOT NULL,
    "file_name" TEXT,
    "expires_at" TIMESTAMPTZ(6),
    "attempts" INTEGER NOT NULL DEFAULT 1,
    "reserved_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "feedback_speech_usage_pkey" PRIMARY KEY ("session_id", "request_id"),
    CONSTRAINT "feedback_speech_usage_attempts_check" CHECK ("attempts" > 0),
    CONSTRAINT "feedback_speech_usage_characters_check" CHECK ("characters" > 0),
    CONSTRAINT "feedback_speech_usage_file_check" CHECK (
        ("status" = 'done' AND "file_name" IS NOT NULL AND "expires_at" IS NOT NULL)
        OR ("status" <> 'done' AND "file_name" IS NULL AND "expires_at" IS NULL)
    ),
    CONSTRAINT "feedback_speech_usage_status_check" CHECK ("status" IN ('reserved', 'done', 'failed', 'unknown'))
);

CREATE INDEX "feedback_speech_usage_day_user_idx" ON "feedback_speech_usage" ("day", "user_id");

ALTER TABLE "feedback_speech_usage"
    ADD CONSTRAINT "feedback_speech_usage_session_id_fkey"
    FOREIGN KEY ("session_id") REFERENCES "conversations"("id") ON DELETE CASCADE ON UPDATE NO ACTION;
ALTER TABLE "feedback_speech_usage"
    ADD CONSTRAINT "feedback_speech_usage_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;
