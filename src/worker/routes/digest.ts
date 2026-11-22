import { Hono } from "hono";
import { sendDigestForUser } from "../digest";
import { requireUser } from "../middleware";
import type { App } from "../types";

export const digestRoutes = new Hono<App>();

digestRoutes.use("*", requireUser);

/** 自分宛にテスト送信する。RESEND_API_KEY が無い環境では dev ログに出る。 */
digestRoutes.post("/test", async (c) => {
  const result = await sendDigestForUser(c.env, c.get("user").id, new Date(), { force: true });
  if (!result.sent) {
    return c.json({ error: result.reason ?? "send_failed", content: result.content }, 502);
  }
  return c.json({
    ok: true,
    subject: result.subject,
    counts: result.counts,
    logged: !c.env.RESEND_API_KEY,
  });
});
