-- CHAKRA-131: tự điều chỉnh độ khó có kiểm soát (blueprint 3.3).
-- Tùy chọn cấp người dùng, mặc định bật để người học tắt được.
ALTER TABLE "users" ADD COLUMN "auto_difficulty" BOOLEAN NOT NULL DEFAULT true;

-- Mốc tạm dừng sau mỗi lần đổi (tự động hoặc thủ công), tính bằng số lượt đã lưu.
-- NULL nghĩa là không tạm dừng; cột nullable để buổi cũ không phải sửa dữ liệu.
ALTER TABLE "conversations" ADD COLUMN "auto_difficulty_hold_until" INTEGER;
