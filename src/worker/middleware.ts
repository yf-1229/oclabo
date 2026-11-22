import { eq } from "drizzle-orm";
import { createMiddleware } from "hono/factory";
import { getAuth } from "./auth";
import { getDb } from "./db/client";
import { user, userApiTokens } from "./db/schema";
import { hashApiToken, isApiTokenFormat } from "./tokens";
import type { App } from "./types";

export const requireSession = createMiddleware<App>(async (c, next) => {
  const session = await getAuth(c.env).api.getSession({ headers: c.req.raw.headers });
  if (!session) return c.json({ error: "unauthorized" }, 401);

  c.set("user", session.user as unknown as App["Variables"]["user"]);
  await next();
});

export const requireUser = createMiddleware<App>(async (c, next) => {
  const session = await getAuth(c.env).api.getSession({ headers: c.req.raw.headers });
  if (!session) return c.json({ error: "unauthorized" }, 401);

  const user = session.user as unknown as App["Variables"]["user"];
  if (!user.emailVerified) return c.json({ error: "email_unverified" }, 403);
  if (user.role === "guest") return c.json({ error: "forbidden" }, 403);
  if (user.status !== "active") {
    return c.json({ error: user.status === "suspended" ? "suspended" : "pending" }, 403);
  }

  c.set("user", user);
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
  if (!account || !account.emailVerified || account.role === "guest") {
    return c.json({ error: "forbidden" }, 403);
  }
  if (account.status !== "active") {
    return c.json({ error: account.status === "suspended" ? "suspended" : "pending" }, 403);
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
    digestFrequency: account.digestFrequency,
    digestHour: account.digestHour,
    digestWeekday: account.digestWeekday,
  });
  await next();
});
