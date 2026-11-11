import type { Context } from "hono";
import { currentRow } from "../audit";
import { getDb } from "../db/client";
import { groupMemberSummaries } from "../groups";
import type { App } from "../types";
import type { SessionUser } from "../../shared/tasks";
import { visibleGroups } from "./groups";
import { listTasksResponse } from "./tasks";

/**
 * 外部 LLM 操作 API の読み取り処理。REST (/api/ext/*) と MCP (/api/ext/mcp) の
 * 両方から使う。権限チェックとユーザー情報のスクラブは各 service に従う。
 */

export async function meResponse(c: Context<App>, current: SessionUser): Promise<Response> {
  const rows = await visibleGroups(c.env, current);
  return Response.json({
    user: { id: current.id, name: current.name, role: current.role },
    groups: rows.map((group) => ({ id: group.id, name: group.name })),
  });
}

export async function groupMembersResponse(
  c: Context<App>,
  current: SessionUser,
  groupId: string,
): Promise<Response> {
  const members = await groupMemberSummaries(getDb(c.env.DB), current, groupId);
  if (!members) return Response.json({ error: "forbidden" }, { status: 403 });
  return Response.json({ members });
}

export async function getTaskResponse(
  c: Context<App>,
  current: SessionUser,
  id: string,
): Promise<Response> {
  const db = getDb(c.env.DB);
  const row = (await currentRow(db, "task", id)) as { groupId: string | null } | undefined;
  if (!row || row.groupId === null) return Response.json({ error: "not_found" }, { status: 404 });
  // グループ単位の一覧 (可視性のスクラブ込み) から該当タスクだけを返す。
  const all = await listTasksResponse(c, current, row.groupId);
  if (all.status === 403) return Response.json({ error: "forbidden" }, { status: 403 });
  const payload = (await all.json()) as { tasks: Array<{ id: string }> };
  const task = payload.tasks.find((entry) => entry.id === id);
  if (!task) return Response.json({ error: "not_found" }, { status: 404 });
  return Response.json({ task });
}

/** パスの groupId をボディに差し込む (タスク・イベントの入力は groupId が必須)。 */
export function bodyWithGroupId(raw: unknown, groupId: string) {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return raw;
  return { ...(raw as Record<string, unknown>), groupId };
}
