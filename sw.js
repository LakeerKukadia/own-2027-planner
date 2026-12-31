/* Own 2027 Planner — offline shell + push notifications.
   Network-first so a fresh deploy is picked up immediately; the cached
   copy only serves when the network is gone. API calls are never cached:
   planner data lives in the database and the browser's local cache. */
const CACHE = "own-2027-shell-v2";
const SHELL = [
  "/",
  "/index.html",
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/apple-touch-icon.png",
  "/icons/favicon-32.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return; // never cache planner data or auth
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(event.request, copy));
        }
        return response;
      })
      .catch(async () => {
        const cached = await caches.match(event.request, { ignoreSearch: true });
        if (cached) return cached;
        if (event.request.mode === "navigate") {
          const shell = await caches.match("/index.html");
          if (shell) return shell;
        }
        throw new Error("Offline and not cached");
      })
  );
});

/* ---------- push notifications ---------- */

function urlBase64ToUint8Array(base64String) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function localDateStr(d) {
  return d.getFullYear() + "-" +
    String(d.getMonth() + 1).padStart(2, "0") + "-" +
    String(d.getDate()).padStart(2, "0");
}
function localTimeStr(d) {
  return String(d.getHours()).padStart(2, "0") + ":" +
    String(d.getMinutes()).padStart(2, "0");
}
function fmtTime12(t) {
  const p = String(t).split(":");
  const h = Number(p[0]);
  const ap = h >= 12 ? "PM" : "AM";
  return (h % 12 || 12) + ":" + String(p[1] || "00").padStart(2, "0") + " " + ap;
}

self.addEventListener("push", (event) => {
  let payload = {};
  try { payload = event.data ? event.data.json() : {}; } catch (e) { payload = {}; }
  const title = payload.title || "Own 2027";
  const options = {
    body: payload.body || "Open your planner.",
    icon: "/icons/icon-192.png",
    badge: "/icons/favicon-32.png",
    tag: payload.tag || "own-2027",
    data: payload.data || { url: "/#today" },
  };
  /* Action buttons render on Android/Chrome. iOS ignores them — tapping
     the notification itself opens the app, which logs the wake there. */
  if (Array.isArray(payload.actions) && payload.actions.length) {
    options.actions = payload.actions;
  }
  event.waitUntil(self.registration.showNotification(title, options));
});

async function openApp(url) {
  const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  for (const client of clients) {
    if ("focus" in client) {
      await client.focus();
      /* Already-open app: hand it the action instead of reloading. */
      client.postMessage({ type: "notification-action", url });
      return;
    }
  }
  await self.clients.openWindow(url);
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const url = data.url || "/#today";

  if (event.action === "wake") {
    /* Android "I'm up" button: log it server-side without opening the app. */
    const now = new Date();
    const date = localDateStr(now);
    const time = localTimeStr(now);
    event.waitUntil(
      fetch("/api/push-action", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "wake", date, time }),
      })
        .then(async (res) => {
          if (!res.ok) throw new Error("push-action failed");
          const json = await res.json().catch(() => ({}));
          const logged = json.wakeTime || time;
          await self.registration.showNotification("Own 2027", {
            body: "Logged. Up at " + fmtTime12(logged) + ".",
            icon: "/icons/icon-192.png",
            badge: "/icons/favicon-32.png",
            tag: "wake-logged-" + date,
            data: { kind: "wake-logged", url: "/#today" },
          });
        })
        .catch(() => openApp("/?action=wake#today"))
    );
    return;
  }

  event.waitUntil(openApp(url));
});

/* The push service rotated this device's endpoint: re-subscribe with the
   same key and tell the server, so notifications keep arriving. */
self.addEventListener("pushsubscriptionchange", (event) => {
  event.waitUntil((async () => {
    try {
      let key = event.oldSubscription && event.oldSubscription.options
        ? event.oldSubscription.options.applicationServerKey
        : null;
      if (!key) {
        const res = await fetch("/api/push-config", { credentials: "same-origin" });
        if (!res.ok) return;
        const config = await res.json();
        if (!config.publicKey) return;
        key = urlBase64ToUint8Array(config.publicKey);
      }
      const subscription = await self.registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: key,
      });
      await fetch("/api/push-subscribe", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subscription: subscription.toJSON(),
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
        }),
      });
    } catch (e) { /* next app open re-registers the subscription */ }
  })());
});
