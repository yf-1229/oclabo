import { and, asc, eq, ne, or, type SQL } from "drizzle-orm";
import { Hono } from "hono";
import type { SavedView } from "../../shared/views";
import { EMPTY_BOARD_FILTER, canManageSavedView, type BoardFilter } from "../../shared/views";
import { recordAudit } from "../audit";
import { getDb, type AppDb } from "../db/client";
import { savedViews } from "../db/schema";
import { canAccessGroup, parseGroupId } from "../groups";
import { requireUser } from "../middleware";
import { canManageGroup } from "../permissions";
import { broadcast } from "../realtime";
import type { App } from "../types";
import { boardFilterInput, savedViewInput, savedViewPatchInput } from "../validation";

export const viewRoutes = new Hono<App>();

viewRoutes.use("*", requireUser);

const MAX_VIEWS = 30;

type Row = typeof savedViews.$inferSelect;

function toSavedView(row: Row): SavedView {
  let config: BoardFilter = EMPTY_BOARD_FILTER;
  try {
    const parsed = boardFilterInput.safeParse(JSON.parse(row.config));
    if (parsed.success) config = parsed.data;
  } catch {
    // 壊れた設定は空のフィルタとして扱う
  }
  return {
    id: row.id,
    groupId: row.groupId,
    name: row.name,
    config,
    shared: row.shared,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** 一意制約に合わせて、同じ名前のビューが既にあるか調べる。 */
async function duplicateName(
  db: AppDb,
  view: { groupId: string; userId: string; name: string; shared: boolean; excludeId?: string },
): Promise<boolean> {
  const conditions: SQL[] = view.shared
    ? [
        eq(savedViews.groupId, view.groupId),
        eq(savedViews.shared, true),
        eq(savedViews.name, view.name),
      ]
    : [
        eq(savedViews.userId, view.userId),
        eq(savedViews.groupId, view.groupId),
        eq(savedViews.shared, false),
        eq(savedViews.name, view.name),
      ];
  if (view.excludeId) conditions.push(ne(savedViews.id, view.excludeId));
  const [row] = await db
    .select({ id: savedViews.id })
    .from(savedViews)
    .where(and(...conditions))
    .limit(1);
  return !!row;
}

viewRoutes.get("/", async (c) => {
  const db = getDb(c.env.DB);
  const current = c.get("user");
  const groupId = parseGroupId(c.req.query("groupId"));
  if (!groupId) return c.json({ error: "group_required" }, 400);
  if (!(await canAccessGroup(db, current, groupId))) {
    return c.json({ error: "forbidden" }, 403);
  }
  const rows = await db
    .select()
    .from(savedViews)
    .where(
      and(
        eq(savedViews.groupId, groupId),
        or(eq(savedViews.userId, current.id), eq(savedViews.shared, true)),
      ),
    )
    .orderBy(asc(savedViews.createdAt));
  return c.json({ views: rows.map(toSavedView) });
});

viewRoutes.post("/", async (c) => {
  const parsed = savedViewInput.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return c.json({ error: "invalid_body", issues: parsed.error.issues }, 400);
  }
  const db = getDb(c.env.DB);
  const current = c.get("user");
  if (!(await canAccessGroup(db, current, parsed.data.groupId))) {
    return c.json({ error: "forbidden" }, 403);
  }
  const existing = await db
    .select({ id: savedViews.id })
    .from(savedViews)
    .where(
      and(eq(savedViews.userId, current.id), eq(savedViews.groupId, parsed.data.groupId)),
    );
  if (existing.length >= MAX_VIEWS) return c.json({ error: "too_many_views" }, 400);
  if (
    await duplicateName(db, {
      groupId: parsed.data.groupId,
      userId: current.id,
      name: parsed.data.name,
      shared: parsed.data.shared,
    })
  ) {
    return c.json({ error: "duplicate_name" }, 409);
  }

  const now = new Date();
  const [created] = await db
    .insert(savedViews)
    .values({
      id: crypto.randomUUID(),
      userId: current.id,
      groupId: parsed.data.groupId,
      name: parsed.data.name,
      config: JSON.stringify(parsed.data.config),
      shared: parsed.data.shared,
      createdBy: current.id,
      createdAt: now,
      updatedAt: now,
    })
    .returning();
  if (!created) return c.json({ error: "internal_error" }, 500);

  await recordAudit(db, current.id, "create", "savedView", created.id, null, created);
  await broadcast(c.env, { entity: "savedView", id: created.id, action: "create" });
  return c.json({ view: toSavedView(created) }, 201);
});

viewRoutes.patch("/:id", async (c) => {
  const parsed = savedViewPatchInput.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return c.json({ error: "invalid_body", issues: parsed.error.issues }, 400);
  }
  const db = getDb(c.env.DB);
  const current = c.get("user");
  const id = c.req.param("id");
  const [before] = await db.select().from(savedViews).where(eq(savedViews.id, id)).limit(1);
  if (!before) return c.json({ error: "not_found" }, 404);
  if (!(await canAccessGroup(db, current, before.groupId))) {
    return c.json({ error: "forbidden" }, 403);
  }
  if (
    !canManageSavedView(
      before,
      current.id,
      await canManageGroup(db, current, before.groupId),
    )
  ) {
    return c.json({ error: "forbidden" }, 403);
  }

  const name = parsed.data.name ?? before.name;
  const shared = parsed.data.shared ?? before.shared;
  if (
    await duplicateName(db, {
      groupId: before.groupId,
      userId: before.userId,
      name,
      shared,
      excludeId: id,
    })
  ) {
    return c.json({ error: "duplicate_name" }, 409);
  }

  const [updated] = await db
    .update(savedViews)
    .set({
      ...(parsed.data.name !== undefined ? { name } : {}),
      ...(parsed.data.config !== undefined
        ? { config: JSON.stringify(parsed.data.config) }
        : {}),
      ...(parsed.data.shared !== undefined ? { shared } : {}),
      updatedAt: new Date(),
    })
    .where(eq(savedViews.id, id))
    .returning();
  if (!updated) return c.json({ error: "not_found" }, 404);

  await recordAudit(db, current.id, "update", "savedView", id, before, updated);
  await broadcast(c.env, { entity: "savedView", id, action: "update" });
  return c.json({ view: toSavedView(updated) });
});

viewRoutes.delete("/:id", async (c) => {
  const db = getDb(c.env.DB);
  const current = c.get("user");
  const id = c.req.param("id");
  const [before] = await db.select().from(savedViews).where(eq(savedViews.id, id)).limit(1);
  if (!before) return c.json({ error: "not_found" }, 404);
  if (!(await canAccessGroup(db, current, before.groupId))) {
    return c.json({ error: "forbidden" }, 403);
  }
  if (
    !canManageSavedView(
      before,
      current.id,
      await canManageGroup(db, current, before.groupId),
    )
  ) {
    return c.json({ error: "forbidden" }, 403);
  }

  await db.delete(savedViews).where(eq(savedViews.id, id));
  await recordAudit(db, current.id, "delete", "savedView", id, before, null);
  await broadcast(c.env, { entity: "savedView", id, action: "delete" });
  return c.body(null, 204);
});
