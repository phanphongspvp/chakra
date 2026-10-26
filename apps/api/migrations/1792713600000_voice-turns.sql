-- Up Migration
-- Lượt đã chép lời nhưng chưa có câu trả lời LLM; bản chép lời nằm trong conversation_turns.input.
ALTER TABLE conversation_turns DROP CONSTRAINT conversation_turns_status_check;
ALTER TABLE conversation_turns DROP CONSTRAINT conversation_turns_answer_check;
ALTER TABLE conversation_turns ADD CONSTRAINT conversation_turns_status_check
  CHECK (status IN ('replied', 'failed', 'unknown', 'transcribed'));
ALTER TABLE conversation_turns ADD CONSTRAINT conversation_turns_answer_check
  CHECK ((status = 'replied' AND answer IS NOT NULL AND char_length(answer) BETWEEN 1 AND 2000) OR
         (status IN ('failed', 'unknown', 'transcribed') AND answer IS NULL));

-- Chỉ lưu số liệu hạn mức và trạng thái, không lưu âm thanh hay bản chép lời.
-- reserved: đang gọi STT (hoặc tiến trình dừng giữa chừng); done: đã có bản chép lời;
-- failed: nhà cung cấp từ chối rõ ràng, được thử lại; unknown: không rõ đã xử lý/tính phí chưa, không gọi lại.
CREATE TABLE stt_usage (
  session_id uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  turn_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES users(id),
  day date NOT NULL DEFAULT (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date,
  status text NOT NULL CHECK (status IN ('reserved', 'done', 'failed', 'unknown')),
  bytes integer NOT NULL CHECK (bytes > 0),
  PRIMARY KEY (session_id, turn_id)
);
CREATE INDEX stt_usage_day_user_idx ON stt_usage(day, user_id);

-- Down Migration
DROP TABLE stt_usage;
UPDATE conversation_turns SET status = 'failed' WHERE status = 'transcribed';
ALTER TABLE conversation_turns DROP CONSTRAINT conversation_turns_answer_check;
ALTER TABLE conversation_turns DROP CONSTRAINT conversation_turns_status_check;
ALTER TABLE conversation_turns ADD CONSTRAINT conversation_turns_status_check CHECK (status IN ('replied', 'failed', 'unknown'));
ALTER TABLE conversation_turns ADD CONSTRAINT conversation_turns_answer_check
  CHECK ((status = 'replied' AND answer IS NOT NULL AND char_length(answer) BETWEEN 1 AND 2000) OR
         (status IN ('failed', 'unknown') AND answer IS NULL));
