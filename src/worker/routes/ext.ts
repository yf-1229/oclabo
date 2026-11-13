import { Hono } from "hono";
import { handleMcpMessage } from "../mcp";
import { requireApiToken } from "../middleware";
import { llmExtEnabled } from "../features";
import type { App } from "../types";
import {
  attendEventResponse,
  createEventResponse,
  listEventsResponse,
  updateEventResponse,
} from "./events";
import {
  bodyWithGroupId,
  getTaskResponse,
  groupMembersResponse,
  meResponse,
} from "./ext-reads";
import {
  createTaskResponse,
  listTasksResponse,
  updateTaskResponse,
} from "./tasks";

/**
 * 外部 LLM (ChatGPT / Claude) からこのアプリを操作するための API。
 * セッション認証ではなく個人 API トークン (Bearer) を使う。権限・監査・同期は
 * 内部 API と同じ service 関数 (routes/tasks.ts, routes/events.ts) を通す。
 */
export const extRoutes = new Hono<App>();

// 機能フラグが無効のときは API 全体を封鎖する。
extRoutes.use("*", async (c, next) => {
  if (!llmExtEnabled(c.env)) return c.notFound();
  await next();
});

extRoutes.use("*", requireApiToken);

/** 変更容易にするため、JSON ボディを確実に 1 回だけ読む。 */
async function readJsonBody(c: { req: { json(): Promise<unknown> } }): Promise<unknown> {
  return c.req.json().catch(() => null);
}

extRoutes.get("/me", (c) => meResponse(c, c.get("user")));

extRoutes.get("/groups/:groupId/members", (c) =>
  groupMembersResponse(c, c.get("user"), c.req.param("groupId")),
);

extRoutes.get("/groups/:groupId/tasks", (c) =>
  listTasksResponse(c, c.get("user"), c.req.param("groupId")),
);

extRoutes.post("/groups/:groupId/tasks", async (c) =>
  createTaskResponse(
    c,
    c.get("user"),
    bodyWithGroupId(await readJsonBody(c), c.req.param("groupId")),
  ),
);

extRoutes.get("/tasks/:id", (c) => getTaskResponse(c, c.get("user"), c.req.param("id")));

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
    bodyWithGroupId(await readJsonBody(c), c.req.param("groupId")),
  ),
);

extRoutes.patch("/events/:id", async (c) =>
  updateEventResponse(c, c.get("user"), c.req.param("id"), await readJsonBody(c)),
);

extRoutes.put("/events/:id/attendance", async (c) =>
  attendEventResponse(c, c.get("user"), c.req.param("id"), await readJsonBody(c)),
);

// MCP (Model Context Protocol)。Claude のコネクタなどから使う。ステートレスで、
// トークン認証は他の /api/ext/* と同じミドルウェアで行う。
extRoutes.post("/mcp", async (c) => {
  const message = await c.req.json().catch(() => null);
  const result = await handleMcpMessage(c, c.get("user"), message);
  if (result === null) return c.body(null, 202);
  return c.json(result.body, result.status as 200 | 400);
});

// ストリーム (SSE) は提供しない。ステートレスサーバーなので GET は不要。
extRoutes.get("/mcp", (c) => c.json({ error: "method_not_allowed" }, 405));
