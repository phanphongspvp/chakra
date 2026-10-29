-- Up Migration
-- Chỉ lưu số liệu hạn mức, trạng thái và tên file tạm; không lưu nội dung học tập hay âm thanh trong cơ sở dữ liệu.
-- reserved: đang gọi TTS (hoặc tiến trình dừng giữa chừng); done: có file âm thanh còn hạn;
-- failed: nhà cung cấp từ chối rõ ràng hoặc file đã hết hạn, được tạo lại; unknown: không rõ đã xử lý/tính phí chưa, không gọi lại.
CREATE TABLE tts_usage (
  session_id uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  turn_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES users(id),
  day date NOT NULL DEFAULT (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date,
  status text NOT NULL CHECK (status IN ('reserved', 'done', 'failed', 'unknown')),
  characters integer NOT NULL CHECK (characters > 0),
  file_name text,
  expires_at timestamptz,
  PRIMARY KEY (session_id, turn_id),
  CHECK ((status = 'done' AND file_name IS NOT NULL AND expires_at IS NOT NULL) OR
         (status <> 'done' AND file_name IS NULL AND expires_at IS NULL))
);
CREATE INDEX tts_usage_day_user_idx ON tts_usage(day, user_id);

-- Down Migration
DROP TABLE tts_usage;
