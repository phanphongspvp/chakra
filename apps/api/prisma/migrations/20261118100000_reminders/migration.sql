-- CHAKRA-134: nhắc học qua email, mặc định tắt (blueprint 3.4).
-- Người dùng chỉ bật sau khi đồng ý; mỗi ngày địa phương nhận tối đa một email.

ALTER TABLE "users" ADD COLUMN "reminder_enabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "users" ADD COLUMN "reminder_hour" SMALLINT;
ALTER TABLE "users" ADD COLUMN "reminder_timezone" TEXT;
ALTER TABLE "users" ADD COLUMN "reminder_consent_at" TIMESTAMPTZ(6);
ALTER TABLE "users" ADD COLUMN "reminder_unsubscribe_hash" TEXT;

ALTER TABLE "users"
    ADD CONSTRAINT "users_reminder_hour_check" CHECK (
        "reminder_hour" IS NULL OR ("reminder_hour" >= 8 AND "reminder_hour" <= 20)
    );

-- Không thể bật nhắc mà thiếu mốc đồng ý, giờ nhận hoặc múi giờ.
ALTER TABLE "users"
    ADD CONSTRAINT "users_reminder_consent_check" CHECK (
        NOT "reminder_enabled" OR (
            "reminder_consent_at" IS NOT NULL
            AND "reminder_hour" IS NOT NULL
            AND "reminder_timezone" IS NOT NULL
        )
    );

-- Email do chủ hệ thống cấp; chỉ dùng cho nhắc học, không dùng để đăng nhập.
ALTER TABLE "user_accounts" ADD COLUMN "email" TEXT;
CREATE UNIQUE INDEX "user_accounts_email_key" ON "user_accounts"("email");

CREATE TABLE "reminder_deliveries" (
    "id" BIGSERIAL NOT NULL,
    "user_id" UUID NOT NULL,
    "local_date" DATE NOT NULL,
    "status" TEXT NOT NULL,
    "attempted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "provider_message_id" TEXT,
    "failure_code" TEXT,

    CONSTRAINT "reminder_deliveries_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "reminder_deliveries_status_check" CHECK ("status" IN ('sending', 'sent', 'failed')),
    CONSTRAINT "reminder_deliveries_user_id_fkey" FOREIGN KEY ("user_id")
        REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION
);

CREATE UNIQUE INDEX "reminder_deliveries_user_id_local_date_key"
    ON "reminder_deliveries"("user_id", "local_date");
