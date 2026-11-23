-- CHAKRA-148: đăng ký công khai bằng email @gmail.com + mã xác minh OTP.
-- Tài khoản CLI cũ giữ nguyên: không có email xác minh, không có mốc đồng ý.

ALTER TABLE "user_accounts" ADD COLUMN "email_verified_at" TIMESTAMPTZ(6);
ALTER TABLE "user_accounts" ADD COLUMN "terms_accepted_at" TIMESTAMPTZ(6);

-- Chỉ tài khoản tự đăng ký mới có email đã xác minh, và phải có mốc đồng ý.
ALTER TABLE "user_accounts"
    ADD CONSTRAINT "user_accounts_verified_email_check" CHECK (
        "email_verified_at" IS NULL OR ("email" IS NOT NULL AND "terms_accepted_at" IS NOT NULL)
    );

-- Tài khoản tự đăng ký dùng chính email làm tên tài khoản; tài khoản CLI giữ tên ngắn.
ALTER TABLE "user_accounts" DROP CONSTRAINT "user_accounts_username_check";
ALTER TABLE "user_accounts"
    ADD CONSTRAINT "user_accounts_username_check" CHECK (
        "username" ~ '^[a-z0-9][a-z0-9._-]{2,31}$'
        OR "username" ~ '^[^@[:space:]]+@gmail\.com$'
    );

-- Đăng ký đang chờ xác minh. Mã OTP chỉ lưu dạng băm Argon2id.
CREATE TABLE "pending_registrations" (
    "email" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "code_hash" TEXT NOT NULL,
    "code_expires_at" TIMESTAMPTZ(6) NOT NULL,
    "failed_attempts" INTEGER NOT NULL DEFAULT 0,
    "consent_at" TIMESTAMPTZ(6) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pending_registrations_pkey" PRIMARY KEY ("email"),
    CONSTRAINT "pending_registrations_failed_attempts_check" CHECK ("failed_attempts" >= 0)
);

-- Đếm số lần gửi mã theo email cho cả email đã có tài khoản, để thông báo
-- giới hạn tần suất giống nhau và không làm lộ email đã tồn tại.
CREATE TABLE "registration_throttles" (
    "email" TEXT NOT NULL,
    "window_started_at" TIMESTAMPTZ(6) NOT NULL,
    "send_count" INTEGER NOT NULL,
    "last_sent_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "registration_throttles_pkey" PRIMARY KEY ("email"),
    CONSTRAINT "registration_throttles_send_count_check" CHECK ("send_count" >= 1)
);
