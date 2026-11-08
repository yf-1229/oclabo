import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { Hono } from "hono";
import { getDb } from "../db/client";
import {
  attendance,
  decisions,
  events,
  messages,
  minutes,
  taskAssignees,
  tasks,
  user,
} from "../db/schema";
import { buildMarkdown, type ExportBundle } from "../export";
import { assignedGroupIds, seesAllGroups, visibleMemberIds } from "../groups";
import { requireUser } from "../middleware";
import { can } from "../permissions";
import type { App } from "../types";
import { exportInput } from "../validation";

export const exportRoutes = new Hono<App>();

exportRoutes.use("*", requireUser);

exportRoutes.post("/", async (c) => {
  const parsed = exportInput.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return c.json({ error: "invalid_body", issues: parsed.error.issues }, 400);
  }

  const db = getDb(c.env.DB);
  const types = parsed.data.types;
  const groupId = parsed.data.groupId;
  const current = c.get("user");
  // groupId が null の全体エクスポートは owner のみ (can が owner 以外を false にする)。
  if (!(await can(db, current, groupId, "export.run"))) {
    return c.json({ error: "forbidden" }, 403);
  }
  const memberGroupIds = seesAllGroups(current) ? null : await assignedGroupIds(db, current.id);
  const visibleUserIds = await visibleMemberIds(db, current);
  const visibleUsers = visibleUserIds ? new Set(visibleUserIds) : null;
  const members = Object.fromEntries(
    (await db.select({ id: user.id, name: user.name }).from(user))
      .filter((row) => !visibleUsers || visibleUsers.has(row.id))
      .map((row) => [row.id, row.name]),
  );

  const taskRows = types.includes("tasks")
    ? await db
        .select({
          id: tasks.id,
          title: tasks.title,
          status: tasks.status,
          priority: tasks.priority,
          dueDate: tasks.dueDate,
        })
        .from(tasks)
        .where(
          groupId
            ? and(isNull(tasks.deletedAt), eq(tasks.groupId, groupId))
            : isNull(tasks.deletedAt),
        )
        .orderBy(desc(tasks.createdAt))
    : [];
  // D1 は 1 クエリ 100 バインドまでなので分割する。
  const taskAssigneeRows: Array<typeof taskAssignees.$inferSelect> = [];
  for (let i = 0; i < taskRows.length; i += 100) {
    taskAssigneeRows.push(
      ...(await db
        .select()
        .from(taskAssignees)
        .where(
          inArray(
            taskAssignees.taskId,
            taskRows.slice(i, i + 100).map((row) => row.id),
          ),
        )
        .orderBy(taskAssignees.userId)),
    );
  }
  const assigneesByTask = new Map<string, string[]>();
  for (const row of taskAssigneeRows) {
    const ids = assigneesByTask.get(row.taskId) ?? [];
    ids.push(row.userId);
    assigneesByTask.set(row.taskId, ids);
  }

  const bundle: ExportBundle = {
    tasks: taskRows.map(({ id, ...row }) => ({ ...row, assigneeIds: assigneesByTask.get(id) ?? [] })),
    decisions: types.includes("decisions")
      ? await db
          .select({ title: decisions.title, body: decisions.body, decidedAt: decisions.decidedAt })
          .from(decisions)
          .where(
            groupId
              ? and(isNull(decisions.deletedAt), eq(decisions.groupId, groupId))
              : isNull(decisions.deletedAt),
          )
          .orderBy(desc(decisions.decidedAt))
      : [],
    events: types.includes("events")
      ? await db
          .select({
            id: events.id,
            title: events.title,
            startsAt: events.startsAt,
            location: events.location,
          })
          .from(events)
          .where(
            groupId
              ? and(isNull(events.deletedAt), eq(events.groupId, groupId))
              : isNull(events.deletedAt),
          )
          .orderBy(desc(events.startsAt))
      : [],
    attendance: types.includes("events")
      ? await db
          .select({
            eventId: attendance.eventId,
            userId: attendance.userId,
            status: attendance.status,
            comment: attendance.comment,
          })
          .from(attendance)
          .innerJoin(events, eq(attendance.eventId, events.id))
          .where(
            and(
              groupId
                ? eq(events.groupId, groupId)
                : memberGroupIds
                  ? memberGroupIds.length
                    ? inArray(events.groupId, memberGroupIds)
                    : eq(events.groupId, "")
                  : undefined,
              visibleUsers ? inArray(attendance.userId, [...visibleUsers]) : undefined,
            ),
          )
      : [],
    messages: types.includes("messages")
      ? await db
          .select({ senderName: messages.senderName, sentAt: messages.sentAt, body: messages.body })
          .from(messages)
          .where(
            groupId
              ? eq(messages.groupId, groupId)
              : memberGroupIds
                ? memberGroupIds.length
                  ? inArray(messages.groupId, memberGroupIds)
                  : eq(messages.groupId, "")
                : undefined,
          )
          .orderBy(desc(messages.sentAt))
      : [],
    minutes: types.includes("minutes")
      ? await db
          .select({
            title: minutes.title,
            heldAt: minutes.heldAt,
            bodyMarkdown: minutes.bodyMarkdown,
          })
          .from(minutes)
          .where(
            groupId
              ? and(isNull(minutes.deletedAt), eq(minutes.groupId, groupId))
              : isNull(minutes.deletedAt),
          )
          .orderBy(desc(minutes.heldAt))
      : [],
    members,
  };

  const markdown = buildMarkdown(types, bundle);
  const filename = `oclabo-${new Date().toISOString().slice(0, 10)}.md`;
  return new Response(markdown, {
    headers: {
      "content-type": "text/markdown; charset=utf-8",
      "content-disposition": `attachment; filename="${filename}"`,
      "x-content-type-options": "nosniff",
    },
  });
});

