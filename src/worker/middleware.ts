import { eq } from "drizzle-orm";
import { createMiddleware } from "hono/factory";
import { getAuth } from "./auth";
import { getDb } from "./db/client";
import { user, userApiTokens } from "./db/schema";
import { activeMembership } from "./orgs";
import { hashApiToken, isApiTokenFormat } from "./tokens";
import type { App } from "./types";

/** セッションだけを見る。オンボーディング前のユーザーも通す。 */
export const requireSession = createMiddleware<App>(async (c, next) => {
  const session = await getAuth(c.env).api.getSession({ headers: c.req.raw.headers });
  if (!session) return c.json({ error: "unauthorized" }, 401);

  c.set("user", session.user as unknown as App["Variables"]["user"]);
  c.set("membership", null);
  await next();
});

/**
 * メール確認済みのセッション。オンボーディング (組織の作成・参加) は
 * 組織に属する前でも呼べる必要があるため、membership は要求しない。
 */
export const requireVerified = createMiddleware<App>(async (c, next) => {
  const session = await getAuth(c.env).api.getSession({ headers: c.req.raw.headers });
  if (!session) return c.json({ error: "unauthorized" }, 401);

  const current = session.user as unknown as App["Variables"]["user"];
  if (!current.emailVerified) return c.json({ error: "email_unverified" }, 403);
  if (current.status === "suspended") return c.json({ error: "suspended" }, 403);

  c.set("user", current);
  c.set("membership", null);
  await next();
});

/**
 * アプリのデータ API を通す。メール確認済みかつ有効な所属組織 (または owner) が条件。
 * アカウントの status=pending は「組織の承認待ち」を意味するようになったため、
 * ここでは suspended だけを拒否する。
 */
export const requireUser = createMiddleware<App>(async (c, next) => {
  const session = await getAuth(c.env).api.getSession({ headers: c.req.raw.headers });
  if (!session) return c.json({ error: "unauthorized" }, 401);

  const current = session.user as unknown as App["Variables"]["user"];
  if (!current.emailVerified) return c.json({ error: "email_unverified" }, 403);
  if (current.status === "suspended") return c.json({ error: "suspended" }, 403);

  const db = getDb(c.env.DB);
  const membership = await activeMembership(db, current.id);
  if (!membership && current.role !== "owner") return c.json({ error: "onboarding_required" }, 403);

  c.set("user", current);
  c.set("membership", membership);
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
  if (!account || !account.emailVerified || account.status === "suspended") {
    return c.json({ error: "forbidden" }, 403);
  }
  const membership = await activeMembership(db, account.id);
  if (!membership && account.role !== "owner") {
    return c.json({ error: "onboarding_required" }, 403);
  }

  // last_used_at の更新は頻発させない (1 分以内はスキップ)。
  const lastUsed = row.lastUsedAt?.getTime() ?? 0;
  if (Date.now() - lastUsed > 60_000) {
    await db
      .update(userApiTokens)
      .set({ lastUsedAt: new Date() })
      .where(eq(userApiTokens.id, row.id));
  }

  c.set("user", {
    id: account.id,
    email: account.email,
    name: account.name,
    role: account.role,
    status: account.status,
    emailVerified: account.emailVerified,
    aiEnabled: account.aiEnabled,
  });
  c.set("membership", membership);
  await next();
});
