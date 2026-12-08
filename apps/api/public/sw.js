// Pearl Service Worker: nur für Mitteilungen. Kein Offline-Cache, damit nie veraltete Daten angezeigt werden.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let msg = { title: "Pearl", body: "Es gibt etwas Neues." };
  try { if (event.data) msg = { ...msg, ...event.data.json() }; } catch {}
  event.waitUntil(self.registration.showNotification(msg.title, {
    body: msg.body, tag: msg.tag, data: { url: msg.url || "/" },
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/", self.location.origin).href;
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const c of all) { if ("focus" in c) { await c.navigate(url).catch(() => {}); return c.focus(); } }
    return self.clients.openWindow(url);
  })());
});
