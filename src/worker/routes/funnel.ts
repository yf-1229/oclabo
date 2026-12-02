import { getCookie, setCookie } from "hono/cookie";
import { Hono } from "hono";
import { getDb } from "../db/client";
import {
  FUNNEL_ANON_COOKIE,
  funnelSubjectFromCookie,
  recordFunnelEventSafe,
  scheduleFunnel,
} from "../funnel";
import type { App } from "../types";

export const funnelRoutes = new Hono<App>();

/**
 * SPA の初回ロード。短命の匿名 id だけを cookie に持ち、訪問を 1 段階だけ記録する。
 * ページビューの詳細や外部送信はしない。
 */
funnelRoutes.post("/site-visit", (c) => {
  const existing = getCookie(c, FUNNEL_ANON_COOKIE);
  const subject = funnelSubjectFromCookie(existing) ?? crypto.randomUUID();
  if (subject !== existing) {
    setCookie(c, FUNNEL_ANON_COOKIE, subject, {
      httpOnly: true,
      sameSite: "Lax",
      path: "/",
      maxAge: 60 * 60 * 24,
      secure: c.env.BETTER_AUTH_URL.startsWith("https://"),
    });
  }

  scheduleFunnel(
    c,
    recordFunnelEventSafe(getDb(c.env.DB), {
      eventKey: "site_visit",
      subjectId: subject,
      referrer: c.req.header("referer") ?? null,
    }),
  );
  return c.json({ ok: true });
});
