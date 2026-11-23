-- CHAKRA-148 (đổi luồng 23/11/2026): xác minh OTP trước, đặt mật khẩu sau.
-- Bản chờ không còn giữ mật khẩu/mốc đồng ý; chỉ giữ mã OTP và token xác minh.
-- Feature chưa từng chạy production nên không có dữ liệu cần chuyển đổi.

ALTER TABLE "pending_registrations" DROP COLUMN "password_hash";
ALTER TABLE "pending_registrations" DROP COLUMN "consent_at";

ALTER TABLE "pending_registrations" ADD COLUMN "verified_at" TIMESTAMPTZ(6);
ALTER TABLE "pending_registrations" ADD COLUMN "verification_token_hash" TEXT;
ALTER TABLE "pending_registrations" ADD COLUMN "verification_expires_at" TIMESTAMPTZ(6);

-- Token xác minh chỉ tồn tại sau khi OTP đúng và phải có đủ mốc/thời hạn.
ALTER TABLE "pending_registrations"
    ADD CONSTRAINT "pending_registrations_verification_check" CHECK (
        ("verified_at" IS NULL AND "verification_token_hash" IS NULL AND "verification_expires_at" IS NULL)
        OR ("verified_at" IS NOT NULL AND "verification_token_hash" IS NOT NULL AND "verification_expires_at" IS NOT NULL)
    );

COMMENT ON COLUMN "pending_registrations"."verification_token_hash"
    IS 'SHA-256 của token cho phép đặt mật khẩu; không lưu token rõ';
