ALTER TABLE "attachments" ADD COLUMN "body_markdown" TEXT;
ALTER TABLE "attachments" ADD COLUMN "status" TEXT NOT NULL DEFAULT 'todo';
ALTER TABLE "attachments" ADD COLUMN "updated_at" INTEGER;
ALTER TABLE "attachments" ADD COLUMN "url" TEXT;
UPDATE "attachments" SET "updated_at" = "created_at" WHERE "updated_at" IS NULL;
