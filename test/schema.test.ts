import { describe, expect, it } from "vitest";
import { attachments, fileChunks, searchCache, user } from "../src/worker/db/schema";

describe("go-with-me schema", () => {
  it("defines the user AI flag and attachment index timestamp", () => {
    expect(user.aiEnabled.name).toBe("ai_enabled");
    expect(attachments.indexedAt.name).toBe("indexed_at");
  });

  it("defines chunk and cache tables", () => {
    expect(fileChunks.fileId.name).toBe("file_id");
    expect(fileChunks.chunkIndex.name).toBe("chunk_index");
    expect(searchCache.key.name).toBe("key");
    expect(searchCache.payload.name).toBe("payload");
  });
});
