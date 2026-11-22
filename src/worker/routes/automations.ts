import { and, asc, eq, isNull } from "drizzle-orm";
import { Hono } from "hono";
import type { AutomationAction } from "../../shared/automation";
import { recordAudit } from "../audit";
import { toAutomationRule } from "../automation";
import { getDb } from "../db/client";
import { automationRules, groupMembers } from "../db/schema";
import { parseGroupId } from "../groups";
import { requireUser } from "../middleware";
import { canManageGroup } from "../permissions";
import { broadcast } from "../realtime";
import type { App } from "../types";
import { automationInput, automationPatch } from "../validation";

export const automationRoutes = new Hono<App>();

automationRoutes.use("*", requireUser);

type Row = typeof automationRules.$inferSelect;

function triggerConfig(trigger: { type: string; to?: string }): string {
  return JSON.stringify(trigger.type === "task.status_changed" ? { to: trigger.to } : {});
}

/** assign_user はグループメンバーだけ許可する。 */
async function invalidAssignees(
  db: ReturnType<typeof getDb>,
  groupId: string,
  actions: AutomationAction[],
): Promise<boolean> {
  const ids = actions.flatMap((action) => (action.type === "assign_user" ? [action.userId] : []));
  if (ids.length === 0) return false;
  const rows = await db
    .select({ userId: groupMembers.userId })
    .from(groupMembers)
    .where(eq(groupMembers.groupId, groupId));
  const allowed = new Set(rows.map((row) => row.userId));
  return ids.some((id) => !allowed.has(id));
}

automationRoutes.get("/", async (c) => {
  const db = getDb(c.env.DB);
  const current = c.get("user");
  const groupId = parseGroupId(c.req.query("groupId"));
  if (!groupId) return c.json({ error: "group_required" }, 400);
  if (!(await canManageGroup(db, current, groupId))) {
    return c.json({ error: "forbidden" }, 403);
  }
  const rows = await db
    .select()
    .from(automationRules)
    .where(and(eq(automationRules.groupId, groupId), isNull(automationRules.deletedAt)))
    .orderBy(asc(automationRules.createdAt));
  return c.json({ rules: rows.map(toAutomationRule) });
});

automationRoutes.post("/", async (c) => {
  const parsed = automationInput.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return c.json({ error: "invalid_body", issues: parsed.error.issues }, 400);
  }
  const db = getDb(c.env.DB);
  const current = c.get("user");
  if (!(await canManageGroup(db, current, parsed.data.groupId))) {
    return c.json({ error: "forbidden" }, 403);
  }
  if (await invalidAssignees(db, parsed.data.groupId, parsed.data.actions)) {
    return c.json({ error: "invalid_assignee" }, 400);
  }

  const now = new Date();
  const [created] = await db
    .insert(automationRules)
    .values({
      id: crypto.randomUUID(),
      groupId: parsed.data.groupId,
      name: parsed.data.name,
      enabled: parsed.data.enabled,
      triggerType: parsed.data.trigger.type,
      triggerConfig: triggerConfig(parsed.data.trigger),
      actions: JSON.stringify(parsed.data.actions),
      createdBy: current.id,
      createdAt: now,
      updatedAt: now,
    })
    .returning();
  if (!created) return c.json({ error: "internal_error" }, 500);

  await recordAudit(db, current.id, "create", "automation", created.id, null, created);
  await broadcast(c.env, { entity: "automation", id: created.id, action: "create" });
  return c.json({ rule: toAutomationRule(created) }, 201);
});

automationRoutes.patch("/:id", async (c) => {
  const parsed = automationPatch.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return c.json({ error: "invalid_body", issues: parsed.error.issues }, 400);
  }
  const db = getDb(c.env.DB);
  const current = c.get("user");
  const id = c.req.param("id");
  const [before] = await db
    .select()
    .from(automationRules)
    .where(and(eq(automationRules.id, id), isNull(automationRules.deletedAt)))
    .limit(1);
  if (!before) return c.json({ error: "not_found" }, 404);
  if (!(await canManageGroup(db, current, before.groupId))) {
    return c.json({ error: "forbidden" }, 403);
  }
  if (parsed.data.actions && (await invalidAssignees(db, before.groupId, parsed.data.actions))) {
    return c.json({ error: "invalid_assignee" }, 400);
  }

  const [updated] = await db
    .update(automationRules)
    .set({
      ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
      ...(parsed.data.enabled !== undefined ? { enabled: parsed.data.enabled } : {}),
      ...(parsed.data.trigger !== undefined
        ? {
            triggerType: parsed.data.trigger.type,
            triggerConfig: triggerConfig(parsed.data.trigger),
          }
        : {}),
      ...(parsed.data.actions !== undefined
        ? { actions: JSON.stringify(parsed.data.actions) }
        : {}),
      updatedAt: new Date(),
    })
    .where(eq(automationRules.id, id))
    .returning();
  if (!updated) return c.json({ error: "not_found" }, 404);

  await recordAudit(db, current.id, "update", "automation", id, before, updated);
  await broadcast(c.env, { entity: "automation", id, action: "update" });
  return c.json({ rule: toAutomationRule(updated) });
});

automationRoutes.delete("/:id", async (c) => {
  const db = getDb(c.env.DB);
  const current = c.get("user");
  const id = c.req.param("id");
  const [before] = await db
    .select()
    .from(automationRules)
    .where(and(eq(automationRules.id, id), isNull(automationRules.deletedAt)))
    .limit(1);
  if (!before) return c.json({ error: "not_found" }, 404);
  if (!(await canManageGroup(db, current, before.groupId))) {
    return c.json({ error: "forbidden" }, 403);
  }

  await db
    .update(automationRules)
    .set({ deletedAt: new Date(), updatedAt: new Date() })
    .where(eq(automationRules.id, id));
  await recordAudit(db, current.id, "delete", "automation", id, before, null);
  await broadcast(c.env, { entity: "automation", id, action: "delete" });
  return c.body(null, 204);
});
