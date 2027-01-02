-- Manual WhatsApp Cloud API connection support.
-- connectionSource records how an account was linked (embedded_signup | manual).
-- webhookVerifyTokenHash stores a SHA-256 hash of the tenant-provided webhook verify token.
ALTER TABLE "WhatsAppAccount" ADD COLUMN "connectionSource" TEXT NOT NULL DEFAULT 'embedded_signup';
ALTER TABLE "WhatsAppAccount" ADD COLUMN "webhookVerifyTokenHash" TEXT;

-- CreateIndex
CREATE INDEX "WhatsAppAccount_webhookVerifyTokenHash_idx" ON "WhatsAppAccount"("webhookVerifyTokenHash");
