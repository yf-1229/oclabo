import { eq } from "drizzle-orm";
import { getDb } from "./db/client";
import { pushSubscriptions } from "./db/schema";
import { checkPushEndpoint } from "../shared/url";
import { encryptPayload, vapidAuthorization, type VapidKeys } from "./webpush";
import type { Bindings } from "./types";

type Db = ReturnType<typeof getDb>;

export type PushMessage = {
  type: string;
  title: string;
  body?: string | null;
  url: string;
};

/** 通知種別のプッシュ通知向けコピー (クライアントのNotificationsDrawerと同じ文言)。 */
const PUSH_TITLES: Record<string, string> = {
  task_assigned: "担当に設定されました",
  task_due: "期限が今日です",
  task_due_changed: "期限が変更されました",
  task_overdue: "期限を過ぎています",
  news_posted: "お知らせが投稿されました",
  org_join_request: "グループへの参加リクエストが届きました",
  org_member_joined: "グループに新しいメンバーが参加しました",
  org_approved: "グループへの参加が承認されました",
};

export function pushTitle(type: string): string {
  return PUSH_TITLES[type] ?? "通知";
}

/** VAPID 鍵が両方設定されているときだけ Web Push が有効。 */
export function vapidKeys(env: Bindings): VapidKeys | null {
  const publicKey = env.VAPID_PUBLIC_KEY?.trim();
  const privateKey = env.VAPID_PRIVATE_KEY?.trim();
  if (!publicKey || !privateKey) return null;
  let subject = env.VAPID_SUBJECT?.trim();
  if (!subject || !subject.startsWith("mailto:")) {
    let host = "localhost";
    try {
      host = new URL(env.BETTER_AUTH_URL).hostname;
    } catch {
      // BETTER_AUTH_URL が壊れている場合はフォールバックの連絡先を使う
    }
    subject = `mailto:noreply@${host}`;
  }
  return { publicKey, privateKey, subject };
}

export async function sendWebPush(
  keys: VapidKeys,
  endpoint: string,
  p256dh: string,
  auth: string,
  payload: unknown,
): Promise<Response> {
  // 保存時に検証しているが、古い行や手動で入った値でも内部ネットワークへ POST しない。
  if (!checkPushEndpoint(endpoint).ok) return new Response(null, { status: 400 });
  const { body } = await encryptPayload(
    p256dh,
    auth,
    new TextEncoder().encode(JSON.stringify(payload)),
  );
  const authorization = await vapidAuthorization(keys, new URL(endpoint).origin);
  return fetch(endpoint, {
    method: "POST",
    // リダイレクトを追うと公開ホストから内部アドレスへ飛ばされうる (SSRF)。
    redirect: "manual",
    headers: {
      Authorization: authorization,
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream",
      TTL: "86400",
      Urgency: "normal",
    },
    body,
  });
}

/**
 * 対象ユーザーの全端末にプッシュ通知を送る。購読が切れていたら行を削除する。
 * ここでの失敗は呼び出し側に伝搬させない。
 */
export async function pushToUser(db: Db, env: Bindings, userId: string, message: PushMessage) {
  try {
    const keys = vapidKeys(env);
    if (!keys) return;
    const subs = await db
      .select()
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.userId, userId));
    if (subs.length === 0) return;
    const payload = {
      type: message.type,
      title: message.title,
      body: message.body ?? "",
      url: message.url,
    };
    await Promise.allSettled(
      subs.map(async (sub) => {
        try {
          // 検証を通らない古い行は送信せず、端末数の枠を空けるために削除する。
          if (!checkPushEndpoint(sub.endpoint).ok) {
            await db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, sub.id));
            return;
          }
          const res = await sendWebPush(keys, sub.endpoint, sub.p256dh, sub.auth, payload);
          if (res.status === 404 || res.status === 410) {
            await db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, sub.id));
          }
        } catch {
          // ネットワーク障害でも他の端末への送信は続ける
        }
      }),
    );
  } catch {
    // 通知失敗で本体の処理を失敗させない
  }
}

/** 通知 payload (JSON 文字列) からプッシュ通知の内容を組み立てる。 */
export function pushMessageFromPayload(type: string, payload: Record<string, unknown>): PushMessage {
  const taskId = typeof payload.taskId === "string" ? payload.taskId : null;
  const groupId = typeof payload.groupId === "string" ? payload.groupId : null;
  const title = typeof payload.title === "string" ? payload.title : null;
  return {
    type,
    title: pushTitle(type),
    body: title,
    url: taskId
      ? groupId
        ? `/groups/${groupId}?task=${encodeURIComponent(taskId)}`
        : `/home?task=${encodeURIComponent(taskId)}`
      : "/home",
  };
}
