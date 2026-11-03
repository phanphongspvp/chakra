-- Up Migration
-- Lưu tiêu đề chủ đề lúc tạo buổi để lịch sử vẫn đúng khi danh sách chủ đề đổi tên hoặc bỏ chủ đề.
ALTER TABLE conversations ADD COLUMN topic_title text;
ALTER TABLE conversations ADD CONSTRAINT conversations_topic_title_check
  CHECK (topic_title IS NULL OR (topic IS NOT NULL AND char_length(topic_title) BETWEEN 1 AND 80 AND topic_title = btrim(topic_title)));

-- Down Migration
ALTER TABLE conversations DROP CONSTRAINT conversations_topic_title_check;
ALTER TABLE conversations DROP COLUMN topic_title;
