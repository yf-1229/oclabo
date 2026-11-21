/**
 * 権限キーと段階の共有定義。Worker とクライアントの両方から参照する。
 *
 * 権限は「組織の役職 (organization_roles) が持つ権限」と「グループ段階
 * (group_member_levels)」の積で決まる。owner は全組織にまたがる特権、
 * 組織に属していない人は guest として権限を持たない。
 */

export const PERMISSION_KEYS = [
  "task.create", "task.edit", "task.delete",
  "decision.create", "decision.edit", "decision.delete",
  "event.create", "event.edit", "event.delete", "event.attend",
  "log.edit", "log.delete",
  "file.upload", "file.edit", "file.delete",
  "goWithMe.search", "goWithMe.reindex", "goWithMe.label",
  "survey.import", "survey.delete", "survey.saveAnalysis",
  "export.run",
  "news.create", "news.edit", "news.delete",
  "group.permission",
  "member.approve", "member.suspend", "role.manage", "org.manage",
] as const;
export type PermissionKey = (typeof PERMISSION_KEYS)[number];

/** 組織の管理権限。Admin 役職だけが持ち、カスタム役職には割り当てられない。 */
export const ORG_PERMISSION_KEYS: PermissionKey[] = [
  "member.approve",
  "member.suspend",
  "role.manage",
  "org.manage",
];

export function isOrgPermission(key: PermissionKey): boolean {
  return ORG_PERMISSION_KEYS.includes(key);
}

export const PERMISSION_LABELS: Record<PermissionKey, string> = {
  "task.create": "タスク作成",
  "task.edit": "タスク編集",
  "task.delete": "タスク削除",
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
  "group.permission": "グループ管理",
  "member.approve": "メンバー承認",
  "member.suspend": "メンバー停止",
  "role.manage": "役職の管理",
  "org.manage": "組織設定",
};

export const PERMISSION_GROUPS: Array<{ label: string; keys: PermissionKey[] }> = [
  { label: "タスク", keys: ["task.create", "task.edit", "task.delete"] },
  { label: "決定事項", keys: ["decision.create", "decision.edit", "decision.delete"] },
  { label: "イベント", keys: ["event.create", "event.edit", "event.delete", "event.attend"] },
  { label: "議事録", keys: ["log.edit", "log.delete"] },
  { label: "アンケート", keys: ["survey.import", "survey.delete", "survey.saveAnalysis"] },
  { label: "ファイル", keys: ["file.upload", "file.edit", "file.delete"] },
  { label: "GoWithMe", keys: ["goWithMe.search", "goWithMe.reindex", "goWithMe.label"] },
  { label: "エクスポート", keys: ["export.run"] },
  { label: "お知らせ", keys: ["news.create", "news.edit", "news.delete"] },
  { label: "グループ", keys: ["group.permission"] },
  { label: "組織", keys: ORG_PERMISSION_KEYS },
];

/** グループに紐づかない全体スコープの権限。 */
export const GLOBAL_PERMISSION_KEYS: PermissionKey[] = ["news.create", "news.edit", "news.delete"];
/** 役職に割り当てられる権限 (組織管理権限は Admin 固定なので除く)。 */
export const CONFIGURABLE_PERMISSION_KEYS: PermissionKey[] = PERMISSION_KEYS.filter(
  (key) => !isOrgPermission(key),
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
    "decision.create", "decision.edit",
    "event.create", "event.edit",
    "log.edit",
    "file.upload", "file.edit",
    "survey.import", "survey.saveAnalysis",
  ],
  manage: [
    ...VIEW_PERMISSIONS,
    "task.create", "task.edit", "task.delete",
    "decision.create", "decision.edit", "decision.delete",
    "event.create", "event.edit", "event.delete",
    "log.edit", "log.delete",
    "file.upload", "file.edit", "file.delete",
    "survey.import", "survey.delete", "survey.saveAnalysis",
    "goWithMe.reindex", "goWithMe.label",
    "export.run",
  ],
};

/** 組織作成時に自動で作る 2 役職の名前。 */
export const ADMIN_ROLE_NAME = "Admin";
export const GENERAL_ROLE_NAME = "一般";

/** Admin 役職の初期権限。組織の管理権限は is_admin 側で付く。 */
export const ADMIN_ROLE_PERMISSIONS: PermissionKey[] = [...CONFIGURABLE_PERMISSION_KEYS];

/** 「一般」役職の初期権限。従来の member の既定値と同じ。 */
export const GENERAL_ROLE_PERMISSIONS: PermissionKey[] = GROUP_PERMISSION_KEYS.filter(
  (key) =>
    !["goWithMe.reindex", "goWithMe.label", "export.run", "group.permission"].includes(key),
);

export function isGlobalPermission(key: PermissionKey): boolean {
  return GLOBAL_PERMISSION_KEYS.includes(key);
}

export function levelAllows(level: PermissionLevel, key: PermissionKey): boolean {
  return LEVEL_PERMISSIONS[level].includes(key);
}

export type PermissionInput = {
  /** アカウントのロール。owner は特別扱い、guest は権限なし。 */
  role: "owner" | "guest";
  /** Admin 役職かどうか。 */
  isAdmin?: boolean;
  /** 所属組織の役職が持つ権限。未所属 (null) は権限なし。 */
  rolePermissions?: readonly PermissionKey[] | null;
  /** 対象グループでの段階。グループが対象外なら null。 */
  level?: PermissionLevel | null;
  /** グループを対象にした判定かどうか。 */
  hasGroup?: boolean;
};

/**
 * 実効権限を解決する。
 * owner → 全権限 / Admin → 全権限 / それ以外 → 役職の権限 ∩ グループ段階。
 */
export function resolvePermissions(input: PermissionInput): PermissionKey[] {
  const { role, isAdmin, rolePermissions, level, hasGroup } = input;
  if (role === "owner") return [...PERMISSION_KEYS];
  if (!rolePermissions || rolePermissions.length === 0) return [];
  if (isAdmin) return [...PERMISSION_KEYS];

  const granted = new Set(rolePermissions.filter((key) => !isOrgPermission(key)));
  const effectiveLevel = hasGroup ? (level ?? "edit") : null;
  return PERMISSION_KEYS.filter((key) => {
    if (!granted.has(key)) return false;
    // グループ管理は組織スコープの能力なので、グループ段階では絞らない。
    if (key === "group.permission") return true;
    if (isGlobalPermission(key)) return true;
    return effectiveLevel ? LEVEL_PERMISSIONS[effectiveLevel].includes(key) : false;
  });
}
