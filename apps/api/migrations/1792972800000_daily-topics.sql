-- Up Migration
-- Buổi cũ chưa có chủ đề vẫn hợp lệ; buổi mới lưu mã chủ đề trong danh sách tĩnh.
ALTER TABLE conversations ADD COLUMN topic text;
ALTER TABLE conversations ADD CONSTRAINT conversations_topic_check
  CHECK (topic IS NULL OR (char_length(topic) BETWEEN 1 AND 64 AND topic = btrim(topic) AND topic ~ '^[a-z0-9][a-z0-9-]{0,63}$'));

-- Down Migration
ALTER TABLE conversations DROP CONSTRAINT conversations_topic_check;
ALTER TABLE conversations DROP COLUMN topic;
