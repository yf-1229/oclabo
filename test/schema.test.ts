import { describe, expect, it } from "vitest";
import {
  attachments,
  commentReactions,
  comments,
  fileChunks,
  searchCache,
  taskChecklistItems,
  user,
} from "../src/worker/db/schema";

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

describe("コメントとチェックリストの schema", () => {
  it("comments は対象とグループを持つ", () => {
    expect(comments.targetType.name).toBe("target_type");
    expect(comments.targetId.name).toBe("target_id");
    expect(comments.groupId.name).toBe("group_id");
    expect(comments.mentions.name).toBe("mentions");
  });

  it("comment_reactions は絵文字を保存する", () => {
    expect(commentReactions.commentId.name).toBe("comment_id");
    expect(commentReactions.userId.name).toBe("user_id");
    expect(commentReactions.emoji.name).toBe("emoji");
  });

  it("task_checklist_items は完了状態と並び順を持つ", () => {
    expect(taskChecklistItems.taskId.name).toBe("task_id");
    expect(taskChecklistItems.done.name).toBe("done");
    expect(taskChecklistItems.position.name).toBe("position");
  });
});
