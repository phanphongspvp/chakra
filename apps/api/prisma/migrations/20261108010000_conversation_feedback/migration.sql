-- CHAKRA-37: trạng thái kết thúc buổi và góp ý cuối buổi.
-- Mỗi buổi có tối đa một góp ý; request_id dùng làm khóa giữ chỗ hạn mức LLM.
ALTER TABLE "conversations" ADD COLUMN "ended_at" TIMESTAMPTZ(6);

CREATE TABLE "conversation_feedback" (
    "session_id" UUID NOT NULL,
    "request_id" UUID NOT NULL,
    "status" TEXT NOT NULL,
    "reason" TEXT,
    "priority" TEXT,
    "explanation" TEXT,
    "example" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "conversation_feedback_pkey" PRIMARY KEY ("session_id"),
    CONSTRAINT "conversation_feedback_status_check" CHECK (("status" = ANY (ARRAY['pending'::text, 'done'::text, 'failed'::text, 'unknown'::text]))),
    CONSTRAINT "conversation_feedback_reason_check" CHECK (
        ("status" = 'pending' AND "reason" IS NULL) OR
        ("status" = 'done' AND "reason" IS NULL) OR
        ("status" = 'failed' AND "reason" = ANY (ARRAY['quota'::text, 'provider'::text, 'empty'::text])) OR
        ("status" = 'unknown' AND "reason" = ANY (ARRAY['timeout'::text, 'invalid'::text, 'error'::text]))
    ),
    CONSTRAINT "conversation_feedback_content_check" CHECK (
        ("status" = 'done'
            AND "priority" IS NOT NULL AND char_length("priority") BETWEEN 1 AND 200 AND "priority" = btrim("priority")
            AND "explanation" IS NOT NULL AND char_length("explanation") BETWEEN 1 AND 600 AND "explanation" = btrim("explanation")
            AND "example" IS NOT NULL AND char_length("example") BETWEEN 1 AND 300 AND "example" = btrim("example"))
        OR
        ("status" <> 'done' AND "priority" IS NULL AND "explanation" IS NULL AND "example" IS NULL)
    )
);

ALTER TABLE "conversation_feedback"
    ADD CONSTRAINT "conversation_feedback_session_id_fkey"
    FOREIGN KEY ("session_id") REFERENCES "conversations"("id") ON DELETE CASCADE ON UPDATE NO ACTION;
