CREATE TABLE IF NOT EXISTS "user_api_tokens" (
  "id" TEXT PRIMARY KEY,
  "user_id" TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  "name" TEXT NOT NULL,
  "token_hash" TEXT NOT NULL,
  "created_at" INTEGER NOT NULL,
  "last_used_at" INTEGER
);

CREATE INDEX IF NOT EXISTS "user_api_tokens_user_idx" ON "user_api_tokens" ("user_id");
CREATE UNIQUE INDEX IF NOT EXISTS "user_api_tokens_hash_idx" ON "user_api_tokens" ("token_hash");
