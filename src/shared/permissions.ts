/** 権限キーと段階の共有定義。Worker とクライアントの両方から参照する。 */

export const PERMISSION_KEYS = [
  "task.create", "task.edit", "task.delete",
  "comment.create", "comment.delete",
  "decision.create", "decision.edit", "decision.delete",
  "event.create", "event.edit", "event.delete", "event.attend",
  "log.edit", "log.delete",
  "file.upload", "file.edit", "file.delete",
  "goWithMe.search", "goWithMe.reindex", "goWithMe.label",
  "survey.import", "survey.delete", "survey.saveAnalysis",
  "export.run",
  "news.create", "news.edit", "news.delete",
  "group.permission",
] as const;
export type PermissionKey = (typeof PERMISSION_KEYS)[number];

export const PERMISSION_LABELS: Record<PermissionKey, string> = {
  "task.create": "タスク作成",
  "task.edit": "タスク編集",
  "task.delete": "タスク削除",
  "comment.create": "コメント投稿",
  "comment.delete": "コメント削除",
  "decision.create": "決定事項作成",
  "decision.edit": "決定事項編集",
  "decision.delete": "決定事項削除",
  "event.create": "イベント作成",
  "event.edit": "イベント編集",
  "event.delete": "イベント削除",
  "event.attend": "出欠回答",
  "log.edit": "議事録編集",
  "log.delete": "議事録削除",
  "survey.import": "アンケート取り込み",
  "survey.delete": "アンケート削除",
  "survey.saveAnalysis": "アンケートまとめ保存",
  "file.upload": "ファイルアップロード",
  "file.edit": "ファイル編集",
  "file.delete": "ファイル削除",
  "goWithMe.search": "GoWithMe 検索",
  "goWithMe.reindex": "GoWithMe 再インデックス",
  "goWithMe.label": "GoWithMe ラベル候補",
  "export.run": "エクスポート実行",
  "news.create": "お知らせ作成",
  "news.edit": "お知らせ編集",
  "news.delete": "お知らせ削除",
  "group.permission": "グループ権限管理",
};

export const PERMISSION_GROUPS: Array<{ label: string; keys: PermissionKey[] }> = [
  { label: "タスク", keys: ["task.create", "task.edit", "task.delete"] },
  { label: "コメント", keys: ["comment.create", "comment.delete"] },
  { label: "決定事項", keys: ["decision.create", "decision.edit", "decision.delete"] },
  { label: "イベント", keys: ["event.create", "event.edit", "event.delete", "event.attend"] },
  { label: "議事録", keys: ["log.edit", "log.delete"] },
  { label: "アンケート", keys: ["survey.import", "survey.delete", "survey.saveAnalysis"] },
  { label: "ファイル", keys: ["file.upload", "file.edit", "file.delete"] },
  { label: "GoWithMe", keys: ["goWithMe.search", "goWithMe.reindex", "goWithMe.label"] },
  { label: "エクスポート", keys: ["export.run"] },
  { label: "お知らせ", keys: ["news.create", "news.edit", "news.delete"] },
  { label: "グループ", keys: ["group.permission"] },
];

/** グループに紐づかない全体スコープの権限。 */
export const GLOBAL_PERMISSION_KEYS: PermissionKey[] = ["news.create", "news.edit", "news.delete"];
export const CONFIGURABLE_PERMISSION_KEYS: PermissionKey[] = PERMISSION_KEYS.filter(
  (key) => key !== "group.permission",
);
export const GROUP_PERMISSION_KEYS: PermissionKey[] = CONFIGURABLE_PERMISSION_KEYS.filter(
  (key) => !GLOBAL_PERMISSION_KEYS.includes(key),
);

export const LEVELS = ["view", "edit", "manage"] as const;
export type PermissionLevel = (typeof LEVELS)[number];

export const LEVEL_LABELS: Record<PermissionLevel, string> = {
  view: "閲覧のみ",
  edit: "編集可",
  manage: "管理可",
};

const VIEW_PERMISSIONS: PermissionKey[] = ["event.attend", "goWithMe.search"];

export const LEVEL_PERMISSIONS: Record<PermissionLevel, PermissionKey[]> = {
  view: VIEW_PERMISSIONS,
  edit: [
    ...VIEW_PERMISSIONS,
    "task.create", "task.edit",
    "comment.create",
    "decision.create", "decision.edit",
    "event.create", "event.edit",
    "log.edit",
    "file.upload", "file.edit",
    "survey.import", "survey.saveAnalysis",
  ],
  manage: [
    ...VIEW_PERMISSIONS,
    "task.create", "task.edit", "task.delete",
    "comment.create", "comment.delete",
    "decision.create", "decision.edit", "decision.delete",
    "event.create", "event.edit", "event.delete",
    "log.edit", "log.delete",
    "file.upload", "file.edit", "file.delete",
    "survey.import", "survey.delete", "survey.saveAnalysis",
    "goWithMe.reindex", "goWithMe.label",
    "export.run",
  ],
};

export const DEFAULT_ROLE_PERMISSIONS: Record<"facilitator" | "member", PermissionKey[]> = {
  facilitator: CONFIGURABLE_PERMISSION_KEYS.filter((key) => key !== "export.run"),
  member: GROUP_PERMISSION_KEYS.filter(
    (key) => !["goWithMe.reindex", "goWithMe.label", "export.run"].includes(key),
  ),
};

export function isGlobalPermission(key: PermissionKey): boolean {
  return GLOBAL_PERMISSION_KEYS.includes(key);
}

export function levelAllows(level: PermissionLevel, key: PermissionKey): boolean {
  return LEVEL_PERMISSIONS[level].includes(key);
}

export function applyOverrides(
  defaults: PermissionKey[],
  rows: Array<{ permission: PermissionKey; allowed: boolean }>,
): PermissionKey[] {
  const set = new Set(defaults);
  for (const row of rows) {
    if (row.allowed) set.add(row.permission);
    else set.delete(row.permission);
  }
  return PERMISSION_KEYS.filter((key) => set.has(key));
}

/** 初期値と選択状態の差分だけを返す。PUT は明示的に変えた行だけ保存する。 */
export function diffPermissions(
  defaults: PermissionKey[],
  selected: PermissionKey[],
): Array<{ permission: PermissionKey; allowed: boolean }> {
  const defaultSet = new Set(defaults);
  const selectedSet = new Set(selected);
  return PERMISSION_KEYS.flatMap((permission) => {
    const allowed = selectedSet.has(permission);
    return defaultSet.has(permission) === allowed ? [] : [{ permission, allowed }];
  });
}

export function resolvePermissions(input: {
  role: "owner" | "facilitator" | "member" | "guest";
  groupRole?: "member" | "facilitator" | null;
  level?: PermissionLevel | null;
  overrides?: Partial<Record<"facilitator" | "member", PermissionKey[]>>;
}): PermissionKey[] {
  const { role, groupRole, level, overrides } = input;
  if (role === "guest") return [];
  if (role === "owner") return [...PERMISSION_KEYS];

  const global = overrides?.[role] ?? DEFAULT_ROLE_PERMISSIONS[role];
  if (!groupRole) {
    return PERMISSION_KEYS.filter((key) => isGlobalPermission(key) && global.includes(key));
  }

  const effectiveLevel = groupRole === "facilitator" ? "manage" : (level ?? "edit");
  return PERMISSION_KEYS.filter((key) => {
    if (key === "group.permission") return groupRole === "facilitator";
    if (isGlobalPermission(key)) return global.includes(key);
    return global.includes(key) && LEVEL_PERMISSIONS[effectiveLevel].includes(key);
  });
}
