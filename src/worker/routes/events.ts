import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { Hono } from "hono";
import { currentRow, recordAudit } from "../audit";
import { scheduleCalendarSync } from "../calendar";
import { getDb } from "../db/client";
import { attendance, events } from "../db/schema";
import {
  assignedGroupIds,
  canAccessGroup,
  parseGroupId,
  scrubUserId,
  seesAllGroups,
  visibleUserIdSet,
} from "../groups";
import { requireUser } from "../middleware";
import { can } from "../permissions";
import { broadcast } from "../realtime";
import type { App } from "../types";
import { attendanceInput, eventInput, eventPatch } from "../validation";

export const eventRoutes = new Hono<App>();

eventRoutes.use("*", requireUser);

type Row = typeof events.$inferSelect;

function parseLabels(value: string): string[] {
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((item) => typeof item === "string") : [];
  } catch {
    return [];
  }
}

function toEvent(row: Row, visible: Set<string> | null) {
  return { ...row, labels: parseLabels(row.labels), createdBy: scrubUserId(row.createdBy, visible) };
}

async function groupCondition(
  db: ReturnType<typeof getDb>,
  current: App["Variables"]["user"],
  groupId: string | null,
) {
  if (groupId) {
    if (!(await canAccessGroup(db, current, groupId))) return null;
    return eq(events.groupId, groupId);
  }
  if (seesAllGroups(current)) return undefined;
  const ids = await assignedGroupIds(db, current.id);
  return ids.length ? inArray(events.groupId, ids) : eq(events.groupId, "");
}

eventRoutes.get("/", async (c) => {
  const db = getDb(c.env.DB);
  const groupId = parseGroupId(c.req.query("groupId"));
  const group = await groupCondition(db, c.get("user"), groupId);
  if (group === null) return c.json({ error: "forbidden" }, 403);

  const filters = [isNull(events.deletedAt)];
  if (group) filters.push(group);
  const rows = await db
    .select()
    .from(events)
    .where(and(...filters))
    .orderBy(asc(events.startsAt));
  const eventIds = rows.map((row) => row.id);
  const visible = await visibleUserIdSet(db, c.get("user"));
  const answers = eventIds.length
    ? await db
        .select()
        .from(attendance)
        .where(
          and(
            inArray(attendance.eventId, eventIds),
            visible ? inArray(attendance.userId, [...visible]) : undefined,
          ),
        )
    : [];
  return c.json({
    events: rows.map((row) => toEvent(row, visible)),
    attendance: answers,
  });
});

eventRoutes.post("/", async (c) => {
  const parsed = eventInput.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return c.json({ error: "invalid_body", issues: parsed.error.issues }, 400);
  }

  const db = getDb(c.env.DB);
  if (!(await can(db, c.get("user"), parsed.data.groupId, "event.create"))) {
    return c.json({ error: "forbidden" }, 403);
  }

  const { labels, ...rest } = parsed.data;
  const now = new Date();
  const [created] = await db
    .insert(events)
    .values({
      id: crypto.randomUUID(),
      ...rest,
      labels: JSON.stringify(labels),
      createdBy: c.get("user").id,
      createdAt: now,
      updatedAt: now,
    })
    .returning();

  await recordAudit(db, c.get("user").id, "create", "event", created!.id, null, created);
  await broadcast(c.env, { entity: "event", id: created!.id, action: "create" });
  scheduleCalendarSync(c, null);
  return c.json({ event: toEvent(created!, null) }, 201);
});

eventRoutes.patch("/:id", async (c) => {
  const parsed = eventPatch.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return c.json({ error: "invalid_body", issues: parsed.error.issues }, 400);
  }

  const db = getDb(c.env.DB);
  const id = c.req.param("id");
  const before = (await currentRow(db, "event", id)) as Row | undefined;
  if (!before) return c.json({ error: "not_found" }, 404);
  if (!(await can(db, c.get("user"), before.groupId, "event.edit"))) {
    return c.json({ error: "forbidden" }, 403);
  }

  const { labels, ...rest } = parsed.data;
  const [updated] = await db
    .update(events)
    .set({
      ...rest,
      ...(labels !== undefined ? { labels: JSON.stringify(labels) } : {}),
      updatedAt: new Date(),
    })
    .where(and(eq(events.id, id), isNull(events.deletedAt)))
    .returning();
  if (!updated) return c.json({ error: "not_found" }, 404);

  await recordAudit(db, c.get("user").id, "update", "event", id, before, updated);
  await broadcast(c.env, { entity: "event", id, action: "update" });
  scheduleCalendarSync(c, null);
  const visible = await visibleUserIdSet(db, c.get("user"));
  return c.json({ event: toEvent(updated, visible) });
});

eventRoutes.delete("/:id", async (c) => {
  const db = getDb(c.env.DB);
  const id = c.req.param("id");
  const before = (await currentRow(db, "event", id)) as Row | undefined;
  if (!before) return c.json({ error: "not_found" }, 404);
  if (!(await can(db, c.get("user"), before.groupId, "event.delete"))) {
    return c.json({ error: "forbidden" }, 403);
  }

  await db.update(events).set({ deletedAt: new Date(), updatedAt: new Date() }).where(eq(events.id, id));
  await recordAudit(db, c.get("user").id, "delete", "event", id, before, null);
  await broadcast(c.env, { entity: "event", id, action: "delete" });
  scheduleCalendarSync(c, null);
  return c.body(null, 204);
});

eventRoutes.put("/:id/attendance", async (c) => {
  const parsed = attendanceInput.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return c.json({ error: "invalid_body", issues: parsed.error.issues }, 400);
  }

  const db = getDb(c.env.DB);
  const eventId = c.req.param("id");
  const userId = c.get("user").id;
  const [event] = await db
    .select({ id: events.id, groupId: events.groupId })
    .from(events)
    .where(and(eq(events.id, eventId), isNull(events.deletedAt)))
    .limit(1);
  if (!event) return c.json({ error: "not_found" }, 404);
  if (!(await can(db, c.get("user"), event.groupId, "event.attend"))) {
    return c.json({ error: "forbidden" }, 403);
  }

  const [before] = await db
    .select()
    .from(attendance)
    .where(and(eq(attendance.eventId, eventId), eq(attendance.userId, userId)))
    .limit(1);

  const values = { ...parsed.data, updatedAt: new Date() };
  const [saved] = await db
    .insert(attendance)
    .values({ eventId, userId, ...values })
    .onConflictDoUpdate({
      target: [attendance.eventId, attendance.userId],
      set: values,
    })
    .returning();

  await recordAudit(
    db,
    userId,
    before ? "update" : "create",
    "attendance",
    `${eventId}:${userId}`,
    before ?? null,
    saved,
  );
  await broadcast(c.env, { entity: "attendance", id: eventId, action: "update" });
  // 出欠は自分のカレンダーにだけ反映する
  scheduleCalendarSync(c, [userId]);
  return c.json({ attendance: saved });
});
