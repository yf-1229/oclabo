import type { MiddlewareHandler } from "hono";
import type { App } from "./types";

/** Same-origin check for state-changing API calls (cookies are SameSite=Lax too). */
export const verifyOrigin: MiddlewareHandler<App> = async (c, next) => {
  // 外部 LLM 操作 API は Bearer トークンのみで、クッキー認証ではないため対象外。
  if (c.req.path.startsWith("/api/ext/")) {
    await next();
    return;
  }
  if (!["GET", "HEAD", "OPTIONS"].includes(c.req.method)) {
    const origin = c.req.header("origin");
    if (origin) {
      const allowed = new Set<string>();
      try {
        allowed.add(new URL(c.req.url).host);
      } catch {
        // ignore malformed request URLs
      }
      try {
        allowed.add(new URL(c.env.BETTER_AUTH_URL).host);
      } catch {
        // BETTER_AUTH_URL may be unset locally
      }
      let originHost = "";
      try {
        originHost = new URL(origin).host;
      } catch {
        return c.json({ error: "invalid_origin" }, 403);
      }
      if (!allowed.has(originHost)) return c.json({ error: "cross_origin_blocked" }, 403);
    }
  }
  await next();
};

export const securityHeaders: MiddlewareHandler<App> = async (c, next) => {
  await next();
  if (c.res.status === 101) return;
  c.res.headers.set("x-content-type-options", "nosniff");
  c.res.headers.set("x-frame-options", "DENY");
  c.res.headers.set("referrer-policy", "no-referrer");
  c.res.headers.set("permissions-policy", "geolocation=(), microphone=(), camera=()");
  c.res.headers.set("cross-origin-opener-policy", "same-origin");
  c.res.headers.set("cache-control", "no-store");
};
