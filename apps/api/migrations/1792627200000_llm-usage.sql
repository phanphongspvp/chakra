-- Up Migration
ALTER TABLE conversation_turns DROP CONSTRAINT conversation_turns_status_check;
ALTER TABLE conversation_turns DROP CONSTRAINT conversation_turns_check;
ALTER TABLE conversation_turns ADD CONSTRAINT conversation_turns_status_check
  CHECK (status IN ('replied', 'failed', 'unknown'));
ALTER TABLE conversation_turns ADD CONSTRAINT conversation_turns_answer_check
  CHECK ((status = 'replied' AND answer IS NOT NULL AND char_length(answer) BETWEEN 1 AND 2000) OR
         (status IN ('failed', 'unknown') AND answer IS NULL));

-- Chỉ lưu số lượng; không lưu nội dung học tập. used_tokens NULL nghĩa là chưa chốt:
-- khi tính hạn mức dùng reserved_tokens, và lượt đó được coi là "unknown".
CREATE TABLE llm_usage (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id),
  session_id uuid NOT NULL,
  turn_id uuid NOT NULL,
  day date NOT NULL DEFAULT (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date,
  reserved_tokens integer NOT NULL CHECK (reserved_tokens > 0),
  used_tokens integer CHECK (used_tokens >= 0)
);
CREATE INDEX llm_usage_day_user_idx ON llm_usage(day, user_id);
CREATE INDEX llm_usage_open_idx ON llm_usage(session_id, turn_id) WHERE used_tokens IS NULL;

-- Down Migration
DROP TABLE llm_usage;
UPDATE conversation_turns SET status = 'failed' WHERE status = 'unknown';
ALTER TABLE conversation_turns DROP CONSTRAINT conversation_turns_answer_check;
ALTER TABLE conversation_turns DROP CONSTRAINT conversation_turns_status_check;
ALTER TABLE conversation_turns ADD CONSTRAINT conversation_turns_status_check CHECK (status IN ('replied', 'failed'));
ALTER TABLE conversation_turns ADD CONSTRAINT conversation_turns_check
  CHECK ((status = 'replied' AND answer IS NOT NULL AND char_length(answer) BETWEEN 1 AND 2000) OR
         (status = 'failed' AND answer IS NULL));
