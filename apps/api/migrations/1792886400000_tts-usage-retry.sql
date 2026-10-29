-- Up Migration
-- Đếm số lần gọi TTS thật: mỗi lần giữ chỗ tính một suất, để thử lại một lượt cũng tốn hạn mức.
ALTER TABLE tts_usage ADD COLUMN attempts integer NOT NULL DEFAULT 1 CHECK (attempts > 0);
-- Mốc giữ chỗ gần nhất. Dòng `reserved` cũ hơn ngưỡng nghĩa là tiến trình đã dừng giữa chừng:
-- cho phép giữ chỗ lại thay vì khóa lượt đọc vĩnh viễn. Không dùng `expires_at` cho việc này
-- vì ràng buộc CHECK buộc trạng thái `reserved` phải có `expires_at IS NULL`.
ALTER TABLE tts_usage ADD COLUMN reserved_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- Down Migration
ALTER TABLE tts_usage DROP COLUMN reserved_at;
ALTER TABLE tts_usage DROP COLUMN attempts;
