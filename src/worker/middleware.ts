import { createMiddleware } from "hono/factory";
import { getAuth } from "./auth";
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

/** Owner or facilitator: manage announcements and every group. */
export const requireStaff = createMiddleware<App>(async (c, next) => {
  const role = c.get("user").role;
  if (role !== "owner" && role !== "facilitator") return c.json({ error: "forbidden" }, 403);
  await next();
});
