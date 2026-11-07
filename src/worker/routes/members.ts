import { and, eq, ne } from "drizzle-orm";
import { Hono } from "hono";
import { getDb } from "../db/client";
import { user } from "../db/schema";
import { requireUser } from "../middleware";
import type { App } from "../types";

export const memberRoutes = new Hono<App>();

memberRoutes.use("*", requireUser);

memberRoutes.get("/", async (c) => {
  const rows = await getDb(c.env.DB)
    .select({ id: user.id, name: user.name, role: user.role })
    .from(user)
    .where(and(eq(user.status, "active"), ne(user.role, "guest")));
  return c.json({ members: rows });
});
