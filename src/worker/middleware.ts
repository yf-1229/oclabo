import { asc, eq } from "drizzle-orm";
import { createMiddleware } from "hono/factory";
import type { SessionOrg, SessionUser } from "../shared/tasks";
import { getAuth } from "./auth";
import { getDb } from "./db/client";
import { organizations, session as sessionTable, user, userApiTokens } from "./db/schema";
import { pickActiveMembership, resolveMemberships, type Membership } from "./orgs";
import { hashApiToken, isApiTokenFormat } from "./tokens";
import type { App } from "./types";

type RawUser = {
  id: string;
  email: string;
  name: string;
  role: "owner" | "guest";
  status: "pending" | "active" | "suspended";
  emailVerified: boolean;
  aiEnabled?: boolean;
  digestFrequency?: "off" | "daily" | "weekly";
  digestHour?: number;
  digestWeekday?: number;
  locale?: "ja" | "en" | null;
};

function toSessionOrg(membership: Membership): SessionOrg {
  return {
    id: membership.orgId,
    name: membership.orgName,
    roleName: membership.roleName,
    isAdmin: membership.isAdmin,
    status: membership.status,
  };
}

/**
 * セッションのユーザーに、アクティブ組織と参加組織一覧を足す。
 * アクティブ組織は session.active_org_id (サーバー側) だけを信じる。
 * 未指定・参加していない組織なら active の最古に戻す。owner は全組織に通行できる。
 */
export async function buildSessionUser(
  env: App["Bindings"],
  raw: RawUser,
  activeOrgId: string | null = null,
): Promise<SessionUser> {
  const db = getDb(env.DB);
  const memberships = await resolveMemberships(db, raw.id);
  let membership = pickActiveMembership(memberships, activeOrgId);

  if (raw.role === "owner" && activeOrgId && membership?.orgId !== activeOrgId) {
    const [org] = await db
      .select()
      .from(organizations)
      .where(eq(organizations.id, activeOrgId))
      .limit(1);
    if (org) {
      membership = {
        orgId: org.id,
        orgName: org.name,
        inviteCode: org.inviteCode,
        roleId: null,
        roleName: null,
        isAdmin: false,
        status: "active",
        permissions: [],
      };
    }
  }

  let orgs: SessionOrg[];
  if (raw.role === "owner") {
    // owner は参加行の無い組織にも切り替えられるので、全組織を一覧に出す。
    const all = await db
      .select({ id: organizations.id, name: organizations.name })
      .from(organizations)
      .orderBy(asc(organizations.createdAt));
    const byId = new Map(memberships.map((item) => [item.orgId, item]));
    orgs = all.map((org) => {
      const own = byId.get(org.id);
      return {
        id: org.id,
        name: org.name,
        roleName: own?.roleName ?? null,
        isAdmin: !!own?.isAdmin,
        status: own?.status ?? "active",
      };
    });
  } else {
    orgs = memberships.map(toSessionOrg);
  }

  const guestEmail = (env.GUEST_EMAIL ?? "guest@example.com").trim().toLowerCase();
  return {
    id: raw.id,
    email: raw.email,
    name: raw.name,
    role: raw.role === "owner" ? "owner" : "guest",
    status: raw.status,
    emailVerified: raw.emailVerified,
    aiEnabled: raw.aiEnabled ?? true,
    digestFrequency: raw.digestFrequency,
    digestHour: raw.digestHour,
    digestWeekday: raw.digestWeekday,
    locale: raw.locale ?? null,
    orgId: membership?.orgId ?? null,
    roleId: membership?.roleId ?? null,
    roleName: membership?.roleName ?? null,
    isAdmin: membership?.isAdmin ?? false,
    membershipStatus: membership?.status ?? null,
    rolePermissions: membership?.permissions ?? [],
    orgs,
    preview: raw.email.trim().toLowerCase() === guestEmail,
  };
}

async function loadSessionUser(env: App["Bindings"], headers: Headers) {
  const session = await getAuth(env).api.getSession({ headers });
  if (!session) return null;
  // better-auth のセッションにはアプリ固有の列が載らないため、D1 から直接読む。
  const [row] = await getDb(env.DB)
    .select({ activeOrgId: sessionTable.activeOrgId })
    .from(sessionTable)
    .where(eq(sessionTable.id, session.session.id))
    .limit(1);
  return buildSessionUser(env, session.user as unknown as RawUser, row?.activeOrgId ?? null);
}

/** ログイン済みなら誰でも。未確認メールや承認待ちでも /me を返せる。 */
export const requireSession = createMiddleware<App>(async (c, next) => {
  const current = await loadSessionUser(c.env, c.req.raw.headers);
  if (!current) return c.json({ error: "unauthorized" }, 401);
  c.set("user", current);
  await next();
});

/**
 * アカウントとして使える状態 (メール確認済み・停止されていない)。
 * 組織未参加でもオンボーディング API は通す。
 */
export const requireAccount = createMiddleware<App>(async (c, next) => {
  const current = await loadSessionUser(c.env, c.req.raw.headers);
  if (!current) return c.json({ error: "unauthorized" }, 401);
  if (!current.emailVerified) return c.json({ error: "email_unverified" }, 403);
  if (current.status === "suspended") return c.json({ error: "suspended" }, 403);
  if (current.preview) return c.json({ error: "forbidden" }, 403);
  c.set("user", current);
  await next();
});

/** 組織に active で参加している (または owner) ユーザーだけ。 */
export const requireUser = createMiddleware<App>(async (c, next) => {
  const current = await loadSessionUser(c.env, c.req.raw.headers);
  if (!current) return c.json({ error: "unauthorized" }, 401);
  if (!current.emailVerified) return c.json({ error: "email_unverified" }, 403);
  if (current.status === "suspended") return c.json({ error: "suspended" }, 403);
  if (current.preview) return c.json({ error: "forbidden" }, 403);
  if (current.role !== "owner") {
    if (current.membershipStatus === "pending") return c.json({ error: "pending" }, 403);
    if (current.membershipStatus === "suspended") return c.json({ error: "suspended" }, 403);
    if (current.membershipStatus !== "active") return c.json({ error: "onboarding" }, 403);
  }

  c.set("user", current);
  await next();
});

/** 組織の Admin 役職または owner。メンバー承認・役職管理・グループ管理に使う。 */
export const requireOrgAdmin = createMiddleware<App>(async (c, next) => {
  const current = c.get("user");
  if (current.role !== "owner" && !current.isAdmin) {
    return c.json({ error: "forbidden" }, 403);
  }
  await next();
});

export const requireOwner = createMiddleware<App>(async (c, next) => {
  if (c.get("user").role !== "owner") return c.json({ error: "forbidden" }, 403);
  await next();
});

/**
 * 外部 LLM 操作 API 用の Bearer トークン認証。セッションと異なりクッキーを
 * 使わないため CSRF の対象外で、requireUser と同一のアカウント状態チェックを課す。
 */
export const requireApiToken = createMiddleware<App>(async (c, next) => {
  const header = c.req.header("authorization") ?? "";
  let token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  // ヘッダーを設定できない一部の MCP クライアント向けのフォールバック。
  // URL はログに残りやすいため、可能なら Bearer ヘッダーを使うこと。
  if (!token) token = c.req.query("token")?.trim() ?? "";
  if (!isApiTokenFormat(token)) return c.json({ error: "unauthorized" }, 401);

  const db = getDb(c.env.DB);
  const hash = await hashApiToken(token);
  const [row] = await db
    .select()
    .from(userApiTokens)
    .where(eq(userApiTokens.tokenHash, hash))
    .limit(1);
  if (!row) return c.json({ error: "unauthorized" }, 401);

  const [account] = await db.select().from(user).where(eq(user.id, row.userId)).limit(1);
  if (!account || !account.emailVerified) return c.json({ error: "forbidden" }, 403);
  if (account.status === "suspended") return c.json({ error: "suspended" }, 403);

  const current = await buildSessionUser(c.env, account);
  if (current.preview) return c.json({ error: "forbidden" }, 403);
  if (current.role !== "owner" && current.membershipStatus !== "active") {
    return c.json({ error: "forbidden" }, 403);
  }

  // last_used_at の更新は頻発させない (1 分以内はスキップ)。
  const lastUsed = row.lastUsedAt?.getTime() ?? 0;
  if (Date.now() - lastUsed > 60_000) {
    await db
      .update(userApiTokens)
      .set({ lastUsedAt: new Date() })
      .where(eq(userApiTokens.id, row.id));
  }

  c.set("user", current);
  await next();
});
