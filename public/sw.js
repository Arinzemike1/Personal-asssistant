/* My Assistant service worker: offline shell, push display, notification actions. */
const VERSION = "v1";
const CACHE = `my-assistant-${VERSION}`;
const DEV = new URL(self.location.href).searchParams.has("dev");
const SHELL = ["/", "/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png"];

// Must match lib/db.ts
const DB_NAME = "my-assistant";
const STORE = "reminders";

self.addEventListener("install", (event) => {
  event.waitUntil(
    (DEV ? Promise.resolve() : caches.open(CACHE).then((c) => c.addAll(SHELL))).then(() =>
      self.skipWaiting(),
    ),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (DEV || req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;

  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put("/", copy));
          return res;
        })
        .catch(() => caches.match("/").then((r) => r || Response.error())),
    );
    return;
  }

  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(CACHE).then((c) => c.put(req, copy));
            }
            return res;
          }),
      ),
    );
    return;
  }

  event.respondWith(
    caches.match(req).then((hit) => {
      const net = fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(() => hit);
      return hit || net;
    }),
  );
});

/* ---------- IndexedDB (shared with the app's Dexie database) ---------- */

function openDb() {
  return new Promise((resolve) => {
    const req = indexedDB.open(DB_NAME);
    req.onsuccess = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.close();
        resolve(null);
      } else resolve(db);
    };
    req.onerror = () => resolve(null);
    // Never create the database here; the app owns its schema.
    req.onupgradeneeded = () => req.transaction && req.transaction.abort();
  });
}

async function getReminder(id) {
  const db = await openDb();
  if (!db) return undefined;
  return new Promise((resolve) => {
    const tx = db.transaction(STORE, "readonly");
    const r = tx.objectStore(STORE).get(id);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => resolve(undefined);
    tx.oncomplete = () => db.close();
  });
}

async function patchReminder(id, changes) {
  const db = await openDb();
  if (!db) return undefined;
  return new Promise((resolve) => {
    const tx = db.transaction(STORE, "readwrite");
    const store = tx.objectStore(STORE);
    const g = store.get(id);
    let next;
    g.onsuccess = () => {
      if (!g.result) return;
      next = { ...g.result, ...changes, updatedAt: Date.now() };
      for (const k of Object.keys(next)) if (next[k] === undefined) delete next[k];
      store.put(next);
    };
    tx.oncomplete = () => {
      db.close();
      resolve(next);
    };
    tx.onerror = () => resolve(undefined);
  });
}

async function tellClients(message) {
  const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  for (const c of all) c.postMessage(message);
}

/* ---------- Push ---------- */

function reminderOptions(data, silent) {
  return {
    body: data.body || "It's time — you asked me to remind you.",
    icon: "/icons/icon-192.png",
    badge: "/icons/badge-96.png",
    tag: `reminder-${data.id}`,
    renotify: !silent,
    silent: Boolean(silent),
    requireInteraction: true,
    vibrate: [180, 80, 180],
    timestamp: data.dueAt,
    data: { id: data.id, dueAt: data.dueAt, url: `/?focus=${data.id}` },
    actions: [
      { action: "done", title: "Mark done" },
      { action: "snooze", title: "Snooze 10 min" },
    ],
  };
}

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: "My Assistant", body: event.data && event.data.text() };
  }

  event.waitUntil(
    (async () => {
      if (data.type !== "reminder" || !data.id) {
        await self.registration.showNotification(data.title || "My Assistant", {
          body: data.body,
          icon: "/icons/icon-192.png",
          badge: "/icons/badge-96.png",
          tag: data.type || "general",
        });
        return;
      }

      const local = await getReminder(data.id);
      // Deleted, done or moved since this push was queued. Browsers require a
      // visible notification per push, so swap in a quiet one and drop it.
      if (local && (local.completedAt || (local.dueAt && local.dueAt !== data.dueAt))) {
        const tag = `stale-${data.id}`;
        await self.registration.showNotification("My Assistant", { tag, silent: true, body: "Reminder updated" });
        const shown = await self.registration.getNotifications({ tag });
        shown.forEach((n) => n.close());
        return;
      }

      const already = local && local.notifiedAt && local.notifiedAt >= data.dueAt - 60_000;
      await self.registration.showNotification(local ? local.title : data.title, reminderOptions(data, already));
      if (local) await patchReminder(data.id, { notifiedAt: Date.now() });
      await tellClients({ type: "reminders-changed" });
    })(),
  );
});

/* ---------- Notification clicks & actions ---------- */

async function reschedule(reminder) {
  try {
    const sub = await self.registration.pushManager.getSubscription();
    if (!sub) return false;
    const res = await fetch("/api/reminders/schedule", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        subscription: sub.toJSON(),
        reminder: {
          id: reminder.id,
          title: reminder.title,
          body: reminder.notes || "Snoozed reminder — it's time now.",
          dueAt: reminder.dueAt,
        },
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function cancelPush(id) {
  try {
    await fetch("/api/reminders/schedule", {
      method: "DELETE",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id }),
    });
  } catch {}
}

async function focusApp(url) {
  const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  for (const c of all) {
    if (new URL(c.url).origin === self.location.origin) {
      await c.focus();
      c.postMessage({ type: "focus-reminder", url });
      return;
    }
  }
  await self.clients.openWindow(url);
}

self.addEventListener("notificationclick", (event) => {
  const n = event.notification;
  const data = n.data || {};
  n.close();

  event.waitUntil(
    (async () => {
      if (data.id && event.action === "done") {
        await patchReminder(data.id, { completedAt: Date.now(), pushScheduled: false });
        await cancelPush(data.id);
        await tellClients({ type: "reminders-changed" });
        return;
      }
      if (data.id && event.action === "snooze") {
        const r = await patchReminder(data.id, {
          dueAt: Date.now() + 10 * 60_000,
          notifiedAt: undefined,
          completedAt: undefined,
        });
        if (r) {
          const ok = await reschedule(r);
          await patchReminder(data.id, { pushScheduled: ok });
        }
        await tellClients({ type: "reminders-changed" });
        return;
      }
      await focusApp(data.url || "/");
    })(),
  );
});
