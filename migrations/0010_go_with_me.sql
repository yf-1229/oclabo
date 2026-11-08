ALTER TABLE "user" ADD COLUMN "ai_enabled" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "attachments" ADD COLUMN "indexed_at" INTEGER;

CREATE TABLE "file_chunks" (
  "id" TEXT PRIMARY KEY NOT NULL,
  "file_id" TEXT NOT NULL,
  "group_id" TEXT,
  "chunk_index" INTEGER NOT NULL,
  "text" TEXT NOT NULL,
  "char_count" INTEGER NOT NULL,
  "kind" TEXT NOT NULL DEFAULT 'body',
  "created_at" INTEGER NOT NULL,
  FOREIGN KEY ("file_id") REFERENCES "attachments"("id") ON DELETE CASCADE
);
CREATE UNIQUE INDEX "file_chunks_file_chunk_idx" ON "file_chunks" ("file_id", "chunk_index");
CREATE INDEX "file_chunks_file_idx" ON "file_chunks" ("file_id");
CREATE INDEX "file_chunks_group_idx" ON "file_chunks" ("group_id");

CREATE TABLE "search_cache" (
  "key" TEXT PRIMARY KEY NOT NULL,
  "group_id" TEXT,
  "payload" TEXT NOT NULL,
  "created_at" INTEGER NOT NULL
);
CREATE INDEX "search_cache_group_idx" ON "search_cache" ("group_id");
CREATE INDEX "search_cache_created_idx" ON "search_cache" ("created_at");
