import { and, eq, inArray, ne } from "drizzle-orm";
import { Hono } from "hono";
import { getDb } from "../db/client";
import { user } from "../db/schema";
import { visibleMemberIds } from "../groups";
import { requireUser } from "../middleware";
import type { App } from "../types";

export const memberRoutes = new Hono<App>();

memberRoutes.use("*", requireUser);

memberRoutes.get("/", async (c) => {
  const db = getDb(c.env.DB);
  const visible = await visibleMemberIds(db, c.get("user"));
  const filters = [eq(user.status, "active"), ne(user.role, "guest")];
  if (visible) filters.push(inArray(user.id, visible));
  const rows = await db
    .select({ id: user.id, name: user.name, role: user.role })
    .from(user)
    .where(and(...filters));
  return c.json({ members: rows });
});
