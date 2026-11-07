CREATE TABLE IF NOT EXISTS "decisions" (
  "id" TEXT PRIMARY KEY NOT NULL,
  "title" TEXT NOT NULL,
  "body" TEXT NOT NULL DEFAULT '',
  "decided_at" TEXT NOT NULL,
  "pinned" INTEGER NOT NULL DEFAULT 0,
  "created_by" TEXT NOT NULL REFERENCES "user"("id"),
  "created_at" INTEGER NOT NULL,
  "updated_at" INTEGER NOT NULL,
  "deleted_at" INTEGER
);

CREATE INDEX IF NOT EXISTS "decisions_decided_at_idx" ON "decisions" ("decided_at");
CREATE INDEX IF NOT EXISTS "decisions_deleted_at_idx" ON "decisions" ("deleted_at");

CREATE TABLE IF NOT EXISTS "events" (
  "id" TEXT PRIMARY KEY NOT NULL,
  "title" TEXT NOT NULL,
  "starts_at" TEXT NOT NULL,
  "ends_at" TEXT,
  "location" TEXT,
  "description" TEXT,
  "created_by" TEXT NOT NULL REFERENCES "user"("id"),
  "created_at" INTEGER NOT NULL,
  "updated_at" INTEGER NOT NULL,
  "deleted_at" INTEGER
);

CREATE INDEX IF NOT EXISTS "events_starts_at_idx" ON "events" ("starts_at");

CREATE TABLE IF NOT EXISTS "attendance" (
  "event_id" TEXT NOT NULL REFERENCES "events"("id") ON DELETE CASCADE,
  "user_id" TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  "status" TEXT NOT NULL,
  "comment" TEXT,
  "updated_at" INTEGER NOT NULL,
  PRIMARY KEY ("event_id", "user_id")
);

CREATE TABLE IF NOT EXISTS "messages" (
  "id" TEXT PRIMARY KEY NOT NULL,
  "conversation_id" TEXT NOT NULL,
  "sender_name" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "sent_at" TEXT NOT NULL,
  "source_file_key" TEXT,
  "source_hash" TEXT,
  "imported_by" TEXT NOT NULL REFERENCES "user"("id"),
  "created_at" INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS "messages_sent_at_idx" ON "messages" ("sent_at");
CREATE INDEX IF NOT EXISTS "messages_sender_idx" ON "messages" ("sender_name");
CREATE INDEX IF NOT EXISTS "messages_source_hash_idx" ON "messages" ("source_hash");

CREATE TABLE IF NOT EXISTS "minutes" (
  "id" TEXT PRIMARY KEY NOT NULL,
  "title" TEXT NOT NULL,
  "held_at" TEXT NOT NULL,
  "event_id" TEXT REFERENCES "events"("id"),
  "body_markdown" TEXT NOT NULL,
  "source_file_key" TEXT,
  "created_by" TEXT NOT NULL REFERENCES "user"("id"),
  "created_at" INTEGER NOT NULL,
  "updated_at" INTEGER NOT NULL,
  "deleted_at" INTEGER
);

CREATE INDEX IF NOT EXISTS "minutes_held_at_idx" ON "minutes" ("held_at");

CREATE TABLE IF NOT EXISTS "attachments" (
  "id" TEXT PRIMARY KEY NOT NULL,
  "r2_key" TEXT NOT NULL,
  "filename" TEXT NOT NULL,
  "content_type" TEXT NOT NULL,
  "size" INTEGER NOT NULL,
  "labels" TEXT NOT NULL DEFAULT '[]',
  "suggested_labels" TEXT NOT NULL DEFAULT '[]',
  "uploaded_by" TEXT NOT NULL REFERENCES "user"("id"),
  "created_at" INTEGER NOT NULL,
  "deleted_at" INTEGER
);

CREATE INDEX IF NOT EXISTS "attachments_deleted_at_idx" ON "attachments" ("deleted_at");

CREATE TABLE IF NOT EXISTS "tally_snapshots" (
  "id" TEXT PRIMARY KEY NOT NULL,
  "form_id" TEXT NOT NULL,
  "fetched_at" INTEGER NOT NULL,
  "payload" TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS "notifications" (
  "id" TEXT PRIMARY KEY NOT NULL,
  "user_id" TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  "type" TEXT NOT NULL,
  "payload" TEXT NOT NULL,
  "read_at" INTEGER,
  "created_at" INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS "notifications_user_idx" ON "notifications" ("user_id", "created_at");

CREATE TABLE IF NOT EXISTS "audit_logs" (
  "id" TEXT PRIMARY KEY NOT NULL,
  "actor_id" TEXT NOT NULL REFERENCES "user"("id"),
  "action" TEXT NOT NULL,
  "entity_type" TEXT NOT NULL,
  "entity_id" TEXT NOT NULL,
  "before" TEXT,
  "after" TEXT,
  "created_at" INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS "audit_logs_created_at_idx" ON "audit_logs" ("created_at");
CREATE INDEX IF NOT EXISTS "audit_logs_entity_idx" ON "audit_logs" ("entity_type", "entity_id");
