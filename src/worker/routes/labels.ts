import { Hono } from "hono";
import { z } from "zod";
import { suggestLabelsFromText } from "../files/labels";
import { requireUser } from "../middleware";
import type { App } from "../types";

export const labelRoutes = new Hono<App>();

labelRoutes.use("*", requireUser);

const suggestInput = z.object({ text: z.string().max(4000) }).strict();

labelRoutes.post("/suggest", async (c) => {
  const parsed = suggestInput.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "invalid_body" }, 400);
  const labels = await suggestLabelsFromText(c.env, c.get("user").aiEnabled !== false, parsed.data.text);
  return c.json({ labels });
});
