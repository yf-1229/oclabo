import {
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { PRIORITIES, TASK_STATUSES } from "../../shared/tasks";

export const user = sqliteTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: integer("email_verified", { mode: "boolean" }).notNull().default(false),
  image: text("image"),
  role: text("role", { enum: ["owner", "guest"] })
    .notNull()
    .default("guest"),
  status: text("status", { enum: ["pending", "active", "suspended"] })
    .notNull()
    .default("pending"),
  aiEnabled: integer("ai_enabled", { mode: "boolean" }).notNull().default(true),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
});

export const session = sqliteTable("session", {
  id: text("id").primaryKey(),
  expiresAt: integer("expires_at", { mode: "timestamp" }).notNull(),
  token: text("token").notNull().unique(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
});

export const account = sqliteTable("account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: integer("access_token_expires_at", { mode: "timestamp" }),
  refreshTokenExpiresAt: integer("refresh_token_expires_at", { mode: "timestamp" }),
  scope: text("scope"),
  password: text("password"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
});

export const verification = sqliteTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: integer("expires_at", { mode: "timestamp" }).notNull(),
  createdAt: integer("created_at", { mode: "timestamp" }),
  updatedAt: integer("updated_at", { mode: "timestamp" }),
});

export const decisions = sqliteTable("decisions", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  body: text("body").notNull().default(""),
  decidedAt: text("decided_at").notNull(),
  pinned: integer("pinned", { mode: "boolean" }).notNull().default(false),
  labels: text("labels").notNull().default("[]"),
  groupId: text("group_id"),
  createdBy: text("created_by")
    .notNull()
    .references(() => user.id),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  deletedAt: integer("deleted_at", { mode: "timestamp" }),
});

export const events = sqliteTable("events", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  startsAt: text("starts_at").notNull(),
  endsAt: text("ends_at"),
  location: text("location"),
  description: text("description"),
  labels: text("labels").notNull().default("[]"),
  groupId: text("group_id"),
  createdBy: text("created_by")
    .notNull()
    .references(() => user.id),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  deletedAt: integer("deleted_at", { mode: "timestamp" }),
});

export const attendance = sqliteTable(
  "attendance",
  {
    eventId: text("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    status: text("status", { enum: ["yes", "no", "maybe"] }).notNull(),
    comment: text("comment"),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.eventId, table.userId] })],
);

export const minutes = sqliteTable("minutes", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  heldAt: text("held_at").notNull(),
  eventId: text("event_id").references(() => events.id),
  bodyMarkdown: text("body_markdown").notNull().default(""),
  url: text("url"),
  sourceFileKey: text("source_file_key"),
  groupId: text("group_id"),
  createdBy: text("created_by")
    .notNull()
    .references(() => user.id),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  deletedAt: integer("deleted_at", { mode: "timestamp" }),
});

export const attachments = sqliteTable("attachments", {
  id: text("id").primaryKey(),
  r2Key: text("r2_key").notNull(),
  filename: text("filename").notNull(),
  contentType: text("content_type").notNull(),
  size: integer("size").notNull(),
  labels: text("labels").notNull().default("[]"),
  suggestedLabels: text("suggested_labels").notNull().default("[]"),
  bodyMarkdown: text("body_markdown"),
  status: text("status").notNull().default("todo"),
  url: text("url"),
  position: integer("position").notNull().default(0),
  groupId: text("group_id"),
  uploadedBy: text("uploaded_by")
    .notNull()
    .references(() => user.id),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp" }),
  deletedAt: integer("deleted_at", { mode: "timestamp" }),
  indexedAt: integer("indexed_at", { mode: "timestamp" }),
});

export const fileChunks = sqliteTable(
  "file_chunks",
  {
    id: text("id").primaryKey(),
    fileId: text("file_id")
      .notNull()
      .references(() => attachments.id, { onDelete: "cascade" }),
    groupId: text("group_id"),
    chunkIndex: integer("chunk_index").notNull(),
    text: text("text").notNull(),
    charCount: integer("char_count").notNull(),
    kind: text("kind", { enum: ["body", "metadata"] }).notNull().default("body"),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  },
  (table) => [
    uniqueIndex("file_chunks_file_chunk_idx").on(table.fileId, table.chunkIndex),
    index("file_chunks_file_idx").on(table.fileId),
    index("file_chunks_group_idx").on(table.groupId),
  ],
);

export const searchCache = sqliteTable(
  "search_cache",
  {
    key: text("key").primaryKey(),
    groupId: text("group_id"),
    payload: text("payload").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  },
  (table) => [
    index("search_cache_group_idx").on(table.groupId),
    index("search_cache_created_idx").on(table.createdAt),
  ],
);

export const surveys = sqliteTable(
  "surveys",
  {
    id: text("id").primaryKey(),
    title: text("title").notNull(),
    fileName: text("file_name").notNull(),
    rowCount: integer("row_count").notNull(),
    columns: text("columns").notNull().default("[]"),
    columnLabels: text("column_labels").notNull().default("[]"),
    r2Key: text("r2_key").notNull(),
    groupId: text("group_id"),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
    deletedAt: integer("deleted_at", { mode: "timestamp" }),
  },
  (table) => [index("surveys_group_idx").on(table.groupId)],
);

export const surveyAnalyses = sqliteTable(
  "survey_analyses",
  {
    id: text("id").primaryKey(),
    surveyId: text("survey_id")
      .notNull()
      .references(() => surveys.id),
    title: text("title").notNull(),
    memo: text("memo").notNull().default(""),
    filters: text("filters").notNull().default("[]"),
    labels: text("labels").notNull().default("[]"),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  },
  (table) => [index("survey_analyses_survey_idx").on(table.surveyId)],
);

export const tallyConnections = sqliteTable("tally_connections", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  apiKey: text("api_key").notNull(),
  formId: text("form_id").notNull(),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
});

export const tallySnapshots = sqliteTable(
  "tally_snapshots",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    formId: text("form_id").notNull(),
    fetchedAt: integer("fetched_at", { mode: "timestamp" }).notNull(),
    payload: text("payload").notNull(),
  },
  (table) => [index("tally_snapshots_user_idx").on(table.userId)],
);

/** Google カレンダー連携。アカウントごとに OAuth トークンを保持する。 */
export const calendarConnections = sqliteTable("calendar_connections", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  googleEmail: text("google_email"),
  accessToken: text("access_token").notNull(),
  refreshToken: text("refresh_token").notNull(),
  /** アクセストークンの失効日時 (エポック ms)。 */
  expiresAt: integer("expires_at").notNull(),
  syncedAt: integer("synced_at", { mode: "timestamp" }),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
});

export const surveyFeedback = sqliteTable(
  "survey_feedback",
  {
    id: text("id").primaryKey(),
    surveyId: text("survey_id")
      .notNull()
      .references(() => surveys.id),
    columnName: text("column_name").notNull(),
    cardKey: text("card_key").notNull(),
    status: text("status", { enum: ["confirmed", "dismissed"] }).notNull(),
    reason: text("reason"),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  },
  (table) => [uniqueIndex("survey_feedback_unique").on(
    table.surveyId,
    table.columnName,
    table.cardKey,
    table.createdBy,
  )],
);

/** 外部 LLM 操作用の個人 API トークン。ハッシュのみ保存し、平文は発行時に一度だけ返す。 */
export const userApiTokens = sqliteTable(
  "user_api_tokens",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    tokenHash: text("token_hash").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
    lastUsedAt: integer("last_used_at", { mode: "timestamp" }),
  },
  (table) => [index("user_api_tokens_user_idx").on(table.userId)],
);

/** Web Push の購読情報。端末ごとに 1 行。解除済み (404/410) は削除する。 */
export const pushSubscriptions = sqliteTable(
  "push_subscriptions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    endpoint: text("endpoint").notNull(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  },
  (table) => [
    uniqueIndex("push_subscriptions_endpoint_idx").on(table.endpoint),
    index("push_subscriptions_user_idx").on(table.userId),
  ],
);

export const notifications = sqliteTable("notifications", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  type: text("type").notNull(),
  payload: text("payload").notNull(),
  readAt: integer("read_at", { mode: "timestamp" }),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
});

export const auditLogs = sqliteTable("audit_logs", {
  id: text("id").primaryKey(),
  actorId: text("actor_id")
    .notNull()
    .references(() => user.id),
  action: text("action").notNull(),
  entityType: text("entity_type").notNull(),
  entityId: text("entity_id").notNull(),
  before: text("before"),
  after: text("after"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
});

export const tasks = sqliteTable("tasks", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  description: text("description"),
  status: text("status", { enum: TASK_STATUSES }).notNull().default("todo"),
  priority: text("priority", { enum: PRIORITIES }).notNull().default("medium"),
  dueDate: text("due_date"),
  position: real("position").notNull(),
  labels: text("labels").notNull().default("[]"),
  /** 担当者のワイルドカード (JSON 配列: "all"|"owner"|"facilitator"|"member")。読み出し時に展開する。 */
  assigneeSelectors: text("assignee_selectors").notNull().default("[]"),
  groupId: text("group_id"),
  createdBy: text("created_by")
    .notNull()
    .references(() => user.id),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  deletedAt: integer("deleted_at", { mode: "timestamp" }),
});

export const taskAssignees = sqliteTable(
  "task_assignees",
  {
    taskId: text("task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (table) => [
    primaryKey({ columns: [table.taskId, table.userId] }),
    index("task_assignees_user_idx").on(table.userId),
  ],
);

export const groups = sqliteTable("groups", {
  id: text("id").primaryKey(),
  /** 所属組織。移行前のグループは既定組織に寄せる (v1 は組織単位で分離)。 */
  orgId: text("org_id").references(() => organizations.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description"),
  position: integer("position").notNull().default(0),
  /** 全員に公開 (未所属でも一覧に出て閲覧できる) グループかどうか。 */
  isPublic: integer("is_public", { mode: "boolean" }).notNull().default(false),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
});

export const groupMemberLevels = sqliteTable(
  "group_member_levels",
  {
    groupId: text("group_id")
      .notNull()
      .references(() => groups.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    level: text("level", { enum: ["view", "edit", "manage"] }).notNull().default("edit"),
  },
  (table) => [primaryKey({ columns: [table.groupId, table.userId] })],
);

/** グループの所属だけを持つ。役職は組織の organization_roles に統一した。 */
export const groupMembers = sqliteTable(
  "group_members",
  {
    groupId: text("group_id")
      .notNull()
      .references(() => groups.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (table) => [primaryKey({ columns: [table.groupId, table.userId] })],
);

export const news = sqliteTable("news", {
  id: text("id").primaryKey(),
  orgId: text("org_id").references(() => organizations.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  body: text("body").notNull().default(""),
  createdBy: text("created_by")
    .notNull()
    .references(() => user.id),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  deletedAt: integer("deleted_at", { mode: "timestamp" }),
});

/** 組織 (テナント)。v1 は 1 ユーザー 1 組織だが、スキーマは複数参加を許す。 */
export const organizations = sqliteTable("organizations", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  description: text("description"),
  /** 招待コード。推測困難な 10 桁。 */
  inviteCode: text("invite_code").notNull().unique(),
  /**
   * 招待からの参加の扱い。manual = Admin の承認待ち (既定)、auto = 参加と同時に active。
   * 身内だけで使う小さいグループは auto を選べる。
   */
  inviteApproval: text("invite_approval", { enum: ["manual", "auto"] })
    .notNull()
    .default("manual"),
  createdBy: text("created_by")
    .notNull()
    .references(() => user.id),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
});

/** 組織ごとの役職。Admin は is_admin=1 で削除不可・組織管理権限を持つ。 */
export const organizationRoles = sqliteTable(
  "organization_roles",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** PERMISSION_KEYS の配列 (JSON)。 */
    permissions: text("permissions").notNull().default("[]"),
    position: integer("position").notNull().default(0),
    isAdmin: integer("is_admin", { mode: "boolean" }).notNull().default(false),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  },
  (table) => [
    uniqueIndex("organization_roles_org_name_idx").on(table.orgId, table.name),
    index("organization_roles_org_idx").on(table.orgId),
  ],
);

/** 組織への所属。Admin が承認するまで pending。 */
export const organizationMembers = sqliteTable(
  "organization_members",
  {
    orgId: text("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    roleId: text("role_id").references(() => organizationRoles.id, { onDelete: "set null" }),
    status: text("status", { enum: ["pending", "active", "suspended"] })
      .notNull()
      .default("pending"),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.orgId, table.userId] }),
    index("organization_members_user_idx").on(table.userId),
  ],
);
