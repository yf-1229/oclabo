import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { getDb } from "../db/client";
import { groups } from "../db/schema";
import { canAccessGroup, parseGroupId } from "../groups";
import { requireUser } from "../middleware";
import { effectivePermissions } from "../permissions";
import type { App } from "../types";

export const permissionRoutes = new Hono<App>();
permissionRoutes.use("*", requireUser);

permissionRoutes.get("/", async (c) => {
  const db = getDb(c.env.DB);
  const groupId = parseGroupId(c.req.query("groupId"));
  if (groupId) {
    const [group] = await db.select({ id: groups.id }).from(groups).where(eq(groups.id, groupId)).limit(1);
    if (!group) return c.json({ error: "not_found" }, 404);
    if (!(await canAccessGroup(db, c.get("user"), groupId))) {
      return c.json({ error: "forbidden" }, 403);
    }
  }
  return c.json(await effectivePermissions(db, c.get("user"), groupId));
});
