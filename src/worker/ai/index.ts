import { and, eq, isNull, or } from "drizzle-orm";
import { chunkMarkdown, metadataChunk } from "../../shared/ai";
import { getDb } from "../db/client";
import { attachments, fileChunks, searchCache } from "../db/schema";
import type { Bindings } from "../types";

/** D1 allows 100 bound parameters per statement; 10 rows x 8 columns = 80. */
const INSERT_BATCH = 10;

function parseLabels(value: string): string[] {
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((item) => typeof item === "string") : [];
  } catch {
    return [];
  }
}

/** Rebuild the chunks for one attachment. Never throws (runs in waitUntil). */
export async function indexFile(env: Bindings, fileId: string): Promise<void> {
  try {
    const db = getDb(env.DB);
    const [row] = await db
      .select()
      .from(attachments)
      .where(and(eq(attachments.id, fileId), isNull(attachments.deletedAt)))
      .limit(1);
    if (!row) return;

    const labels = parseLabels(row.labels);
    const bodyChunks = row.bodyMarkdown ? chunkMarkdown(row.bodyMarkdown).chunks : [];
    const chunks =
      bodyChunks.length > 0 ? bodyChunks : [metadataChunk(row.filename, labels, row.url)];

    await db.delete(fileChunks).where(eq(fileChunks.fileId, fileId));
    const createdAt = new Date();
    for (let start = 0; start < chunks.length; start += INSERT_BATCH) {
      await db.insert(fileChunks).values(
        chunks.slice(start, start + INSERT_BATCH).map((chunk) => ({
          id: `${fileId}:${chunk.index}`,
          fileId,
          groupId: row.groupId,
          orgId: row.orgId,
          chunkIndex: chunk.index,
          text: chunk.text,
          charCount: chunk.charCount,
          kind: chunk.kind,
          createdAt,
        })),
      );
    }

    await db.update(attachments).set({ indexedAt: new Date() }).where(eq(attachments.id, fileId));
    await invalidateSearchCache(env, row.groupId);
  } catch (error) {
    console.error(JSON.stringify({ event: "index_failed", fileId, message: String(error) }));
  }
}

/** Drop the chunks of a deleted attachment. Search still filters `deletedAt` if this fails. */
export async function deleteFileChunks(
  env: Bindings,
  fileId: string,
  groupId: string | null,
): Promise<void> {
  try {
    const db = getDb(env.DB);
    await db.delete(fileChunks).where(eq(fileChunks.fileId, fileId));
    await db.update(attachments).set({ indexedAt: null }).where(eq(attachments.id, fileId));
    await invalidateSearchCache(env, groupId);
  } catch (error) {
    console.error(JSON.stringify({ event: "delete_chunks_failed", fileId, message: String(error) }));
  }
}

export async function invalidateSearchCache(env: Bindings, groupId: string | null): Promise<void> {
  try {
    const db = getDb(env.DB);
    if (groupId === null) {
      await db.delete(searchCache);
    } else {
      await db
        .delete(searchCache)
        .where(or(eq(searchCache.groupId, groupId), isNull(searchCache.groupId)));
    }
  } catch (error) {
    console.error(
      JSON.stringify({ event: "invalidate_search_cache_failed", groupId, message: String(error) }),
    );
  }
}
