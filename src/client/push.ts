// ブラウザ通知 (Web Push) の購読管理。サーバー側は src/worker/push.ts。
import { api } from "./api";

export type PushUiState =
  | "unsupported"
  | "unconfigured"
  | "denied"
  | "off"
  | "on"
  | "busy";

export function pushSupported(): boolean {
  return (
    typeof navigator !== "undefined" &&
    "serviceWorker" in navigator &&
    typeof window !== "undefined" &&
    "PushManager" in window &&
    "Notification" in window
  );
}

/** base64url 文字列を subscribe() の applicationServerKey に変換する。 */
function applicationServerKey(value: string): Uint8Array<ArrayBuffer> {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function registerServiceWorker(): Promise<ServiceWorkerRegistration> {
  await navigator.serviceWorker.register("/webpush-sw.js");
  return navigator.serviceWorker.ready;
}

async function getOrCreateSubscription(
  registration: ServiceWorkerRegistration,
  publicKey: string,
): Promise<PushSubscription> {
  const expected = applicationServerKey(publicKey);
  let subscription = await registration.pushManager.getSubscription();
  if (subscription) {
    // VAPID 鍵が変わっていたら作り直す。
    const current = subscription.options?.applicationServerKey;
    if (!current || new Uint8Array(current).join() !== expected.join()) {
      await subscription.unsubscribe().catch(() => undefined);
      subscription = null;
    }
  }
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: expected,
    });
  }
  return subscription;
}

/** 通知許可を求めて購読を登録する。ボタンのクリックなどユーザー操作内で呼ぶこと。 */
export async function enableBrowserPush(): Promise<PushUiState> {
  if (!pushSupported()) return "unsupported";
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return "denied";
  const { publicKey } = await api<{ publicKey: string | null }>("/push/key");
  if (!publicKey) return "unconfigured";
  const registration = await registerServiceWorker();
  const subscription = await getOrCreateSubscription(registration, publicKey);
  await api("/push/subscribe", {
    method: "POST",
    body: JSON.stringify(subscription.toJSON()),
  });
  return "on";
}

/** 許可済みなら購読を (再) 登録して状態を返す。拒否・未設定は状態として返す。 */
export async function refreshBrowserPush(): Promise<PushUiState> {
  if (!pushSupported()) return "unsupported";
  const { publicKey } = await api<{ publicKey: string | null }>("/push/key");
  if (!publicKey) return "unconfigured";
  if (Notification.permission === "denied") return "denied";
  if (Notification.permission !== "granted") return "off";
  try {
    const registration = await registerServiceWorker();
    const subscription = await getOrCreateSubscription(registration, publicKey);
    await api("/push/subscribe", {
      method: "POST",
      body: JSON.stringify(subscription.toJSON()),
    });
    return "on";
  } catch {
    return "off";
  }
}

export async function disableBrowserPush(): Promise<void> {
  const registration = await navigator.serviceWorker.getRegistration("/webpush-sw.js");
  const subscription = await registration?.pushManager.getSubscription();
  if (subscription) {
    await api("/push/unsubscribe", {
      method: "POST",
      body: JSON.stringify({ endpoint: subscription.endpoint }),
    }).catch(() => undefined);
    await subscription.unsubscribe().catch(() => undefined);
  }
}
