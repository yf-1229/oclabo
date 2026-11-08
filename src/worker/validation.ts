import { z } from "zod";
import { ATTENDANCE_STATUSES, EXPORT_TYPES } from "../shared/domain";
import { TEXT_LIMITS } from "../shared/limits";
import { LEVELS, PERMISSION_KEYS } from "../shared/permissions";
import { PRIORITIES, TASK_STATUSES } from "../shared/tasks";
import { checkUrl } from "../shared/url";

const title = z.string().trim().min(1).max(TEXT_LIMITS.title);

function realDate(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  if (year === undefined || month === undefined || day === undefined) return false;
  const probe = new Date(Date.UTC(year, month - 1, day));
  return (
    probe.getUTCFullYear() === year &&
    probe.getUTCMonth() === month - 1 &&
    probe.getUTCDate() === day
  );
}

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(realDate);
const isoDateTime = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/)
  .refine((value) => {
    const [date, time] = value.split("T");
    if (!date || !time || !realDate(date)) return false;
    const [hour, minute, second = 0] = time.split(":").map(Number);
    return (
      hour !== undefined && minute !== undefined && hour <= 23 && minute <= 59 && second <= 59
    );
  })
  .or(
    z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .refine(realDate),
  );
const nullableText = (max: number) =>
  z
    .string()
    .max(max)
    .nullish()
    .transform((v) => v ?? null);
const labels = z.array(z.string().trim().min(1).max(TEXT_LIMITS.label)).max(TEXT_LIMITS.labelCount);

export const taskInput = z
  .object({
    title,
    description: nullableText(TEXT_LIMITS.taskDescription),
    priority: z.enum(PRIORITIES).default("medium"),
    status: z.enum(TASK_STATUSES).default("todo"),
    dueDate: isoDate
      .nullish()
      .transform((v) => v ?? null),
    assigneeId: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .nullish()
      .transform((v) => v ?? null),
    labels: labels.default([]),
    groupId: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .nullish()
      .transform((v) => v ?? null),
  })
  .strict();

export const taskPatch = z
  .object({
    title: title.optional(),
    description: nullableText(TEXT_LIMITS.taskDescription).optional(),
    priority: z.enum(PRIORITIES).optional(),
    dueDate: isoDate
      .nullish()
      .transform((v) => v ?? null)
      .optional(),
    status: z.enum(TASK_STATUSES).optional(),
    assigneeId: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .nullish()
      .transform((v) => v ?? null)
      .optional(),
    labels: labels.optional(),
    groupId: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .nullish()
      .transform((v) => v ?? null)
      .optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, { message: "no fields to update" });

export const decisionInput = z
  .object({
    title,
    body: z.string().max(TEXT_LIMITS.decisionBody).default(""),
    decidedAt: isoDate,
    pinned: z.boolean().default(false),
    labels: labels.default([]),
    groupId: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .nullish()
      .transform((v) => v ?? null),
  })
  .strict();

export const decisionPatch = z
  .object({
    title: title.optional(),
    body: z.string().max(TEXT_LIMITS.decisionBody).optional(),
    decidedAt: isoDate.optional(),
    pinned: z.boolean().optional(),
    labels: labels.optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, { message: "no fields to update" });

export const eventInput = z
  .object({
    title,
    startsAt: isoDateTime,
    endsAt: isoDateTime
      .nullish()
      .transform((v) => v ?? null),
    location: nullableText(TEXT_LIMITS.title),
    description: nullableText(TEXT_LIMITS.taskDescription),
    labels: labels.default([]),
    groupId: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .nullish()
      .transform((v) => v ?? null),
  })
  .strict();

export const eventPatch = z
  .object({
    title: title.optional(),
    startsAt: isoDateTime.optional(),
    endsAt: isoDateTime
      .nullish()
      .transform((v) => v ?? null)
      .optional(),
    location: nullableText(TEXT_LIMITS.title).optional(),
    description: nullableText(TEXT_LIMITS.taskDescription).optional(),
    labels: labels.optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, { message: "no fields to update" });

export const attendanceInput = z
  .object({
    status: z.enum(ATTENDANCE_STATUSES),
    comment: nullableText(TEXT_LIMITS.attendanceComment),
  })
  .strict();

export const minuteInput = z
  .object({
    title,
    heldAt: isoDate,
    eventId: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .nullish()
      .transform((v) => v ?? null),
    bodyMarkdown: z.string().min(1).max(TEXT_LIMITS.minuteBody),
    groupId: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .nullish()
      .transform((v) => v ?? null),
  })
  .strict();

export const minutePatch = z
  .object({
    title: title.optional(),
    heldAt: isoDate.optional(),
    eventId: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .nullish()
      .transform((v) => v ?? null)
      .optional(),
    bodyMarkdown: z.string().min(1).max(TEXT_LIMITS.minuteBody).optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, { message: "no fields to update" });

const httpUrl = z
  .string()
  .trim()
  .max(TEXT_LIMITS.url)
  .refine((value) => checkUrl(value).ok, { message: "invalid_url" });

export const fileDocumentInput = z
  .object({
    filename: title,
    bodyMarkdown: z.string().max(TEXT_LIMITS.documentBody).default(""),
    groupId: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .nullish()
      .transform((v) => v ?? null),
  })
  .strict();

export const fileLinkInput = z
  .object({
    title,
    url: httpUrl,
    status: z.enum(TASK_STATUSES).default("todo"),
    labels: labels.default([]),
    groupId: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .nullish()
      .transform((v) => v ?? null),
  })
  .strict();

export const fileOrderInput = z
  .object({
    status: z.enum(TASK_STATUSES),
    ids: z.array(z.string().trim().min(1).max(100)).max(500),
  })
  .strict();

export const filePatch = z
  .object({
    filename: title.optional(),
    bodyMarkdown: z.string().max(TEXT_LIMITS.documentBody).optional(),
    status: z.enum(TASK_STATUSES).optional(),
    labels: labels.optional(),
    url: httpUrl.optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, { message: "no fields to update" });

export const exportInput = z
  .object({
    types: z.array(z.enum(EXPORT_TYPES)).min(1).max(EXPORT_TYPES.length),
    groupId: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .nullish()
      .transform((v) => v ?? null),
  })
  .strict();

export const userRoleInput = z
  .object({ role: z.enum(["member", "facilitator"]) })
  .strict();

export const permissionMatrixInput = z
  .object({
    facilitator: z.array(z.enum(PERMISSION_KEYS)).max(PERMISSION_KEYS.length),
    member: z.array(z.enum(PERMISSION_KEYS)).max(PERMISSION_KEYS.length),
  })
  .strict();

export const memberLevelInput = z.object({ level: z.enum(LEVELS) }).strict();

export const meSettingsInput = z.object({ aiEnabled: z.boolean() }).strict();

export const groupInput = z
  .object({
    name: title,
    description: nullableText(TEXT_LIMITS.groupDescription),
  })
  .strict();

export const groupMemberInput = z
  .object({
    userId: z.string().trim().min(1).max(100),
    role: z.enum(["member", "facilitator"]).default("member"),
  })
  .strict();

export const newsInput = z
  .object({
    title,
    body: z.string().max(TEXT_LIMITS.newsBody).default(""),
  })
  .strict();

export const newsPatch = z
  .object({ title: title.optional(), body: z.string().max(TEXT_LIMITS.newsBody).optional() })
  .strict()
  .refine((value) => Object.keys(value).length > 0, { message: "no fields to update" });

export const goWithMeSearchInput = z
  .object({
    query: z.string().trim().max(2000).default(""),
    groupId: z.string().trim().min(1).max(100).nullish().transform((v) => v ?? null),
    labels: labels.max(10).default([]),
    limit: z.number().int().min(1).max(50).default(20),
  })
  .strict()
  .refine((value) => value.query.length > 0 || value.labels.length > 0, {
    message: "query_or_labels_required",
  });

export const goWithMeReindexInput = z
  .object({
    groupId: z.string().trim().min(1).max(100).nullish().transform((v) => v ?? null),
  })
  .strict();

export const goWithMeLabelInput = z
  .object({
    groupId: z.string().trim().min(1).max(100).nullish().transform((v) => v ?? null),
    fileIds: z.array(z.string().trim().min(1).max(100)).max(100).optional(),
    labels: labels.max(10).default([]),
    force: z.boolean().default(false),
  })
  .strict();

export type TaskInput = z.infer<typeof taskInput>;
export type TaskPatch = z.infer<typeof taskPatch>;
