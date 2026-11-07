CREATE TABLE IF NOT EXISTS "allowed_emails" (
  "email" TEXT PRIMARY KEY NOT NULL,
  "role" TEXT NOT NULL DEFAULT 'member',
  "created_at" INTEGER NOT NULL
);
