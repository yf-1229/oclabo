// Web Push 用 Service Worker。バンドルせずそのまま配信する。
// ペアになるクライアント実装は src/client/push.ts。

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  const title = (data && data.title) || "通知";
  const body = (data && data.body) || "";
  const url = (data && data.url) || "/home";
  // 同じ通知先への連続 push は最新 1 件だけ表示する。
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      tag: url,
      data: { url },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/home";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url.startsWith(self.location.origin)) {
          if ("navigate" in client) {
            client.navigate(url).catch(() => undefined);
          }
          return client.focus();
        }
      }
      return self.clients.openWindow(url);
    }),
  );
});
