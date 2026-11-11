import { Hono } from "hono";
import { currentRow } from "../audit";
import { getDb } from "../db/client";
import { groupMemberSummaries } from "../groups";
import { requireApiToken } from "../middleware";
import type { App } from "../types";
import {
  attendEventResponse,
  createEventResponse,
  listEventsResponse,
  updateEventResponse,
} from "./events";
import { visibleGroups } from "./groups";
import {
  createTaskResponse,
  listTasksResponse,
  updateTaskResponse,
} from "./tasks";

/**
 * 外部 LLM (ChatGPT の GPTs Actions など) からこのアプリを操作するための API。
 * セッション認証ではなく個人 API トークン (Bearer) を使う。権限・監査・同期は
 * 内部 API と同じ service 関数 (routes/tasks.ts, routes/events.ts) を通す。
 */
export const extRoutes = new Hono<App>();

extRoutes.use("*", requireApiToken);

/** 変更容易にするため、JSON ボディを確実に 1 回だけ読む。 */
async function readJsonBody(c: { req: { json(): Promise<unknown> } }): Promise<unknown> {
  return c.req.json().catch(() => null);
}

/** パスの groupId をボディに差し込む (タスク・イベントの入力は groupId が必須)。 */
async function bodyWithGroupId(raw: unknown, groupId: string) {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return raw;
  return { ...(raw as Record<string, unknown>), groupId };
}

extRoutes.get("/me", async (c) => {
  const current = c.get("user");
  const rows = await visibleGroups(c.env, current);
  return c.json({
    user: { id: current.id, name: current.name, role: current.role },
    groups: rows.map((group) => ({ id: group.id, name: group.name })),
  });
});

extRoutes.get("/groups/:groupId/members", async (c) => {
  const db = getDb(c.env.DB);
  const members = await groupMemberSummaries(db, c.get("user"), c.req.param("groupId"));
  if (!members) return c.json({ error: "forbidden" }, 403);
  return c.json({ members });
});

extRoutes.get("/groups/:groupId/tasks", (c) =>
  listTasksResponse(c, c.get("user"), c.req.param("groupId")),
);

extRoutes.post("/groups/:groupId/tasks", async (c) =>
  createTaskResponse(
    c,
    c.get("user"),
    await bodyWithGroupId(await readJsonBody(c), c.req.param("groupId")),
  ),
);

extRoutes.get("/tasks/:id", async (c) => {
  const db = getDb(c.env.DB);
  const id = c.req.param("id");
  const row = (await currentRow(db, "task", id)) as { groupId: string | null } | undefined;
  if (!row || row.groupId === null) return c.json({ error: "not_found" }, 404);
  // グループ単位の一覧 (可視性のスクラブ込み) から該当タスクだけを返す。
  const all = await listTasksResponse(c, c.get("user"), row.groupId);
  if (all.status === 403) return c.json({ error: "forbidden" }, 403);
  const payload = (await all.json()) as { tasks: Array<{ id: string }> };
  const task = payload.tasks.find((entry) => entry.id === id);
  if (!task) return c.json({ error: "not_found" }, 404);
  return c.json({ task });
});

extRoutes.patch("/tasks/:id", async (c) =>
  updateTaskResponse(c, c.get("user"), c.req.param("id"), await readJsonBody(c)),
);

extRoutes.get("/groups/:groupId/events", (c) =>
  listEventsResponse(c, c.get("user"), c.req.param("groupId")),
);

extRoutes.post("/groups/:groupId/events", async (c) =>
  createEventResponse(
    c,
    c.get("user"),
    await bodyWithGroupId(await readJsonBody(c), c.req.param("groupId")),
  ),
);

extRoutes.patch("/events/:id", async (c) =>
  updateEventResponse(c, c.get("user"), c.req.param("id"), await readJsonBody(c)),
);

extRoutes.put("/events/:id/attendance", async (c) =>
  attendEventResponse(c, c.get("user"), c.req.param("id"), await readJsonBody(c)),
);
