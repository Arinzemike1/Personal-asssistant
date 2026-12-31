"use client";

import { db, type Reminder } from "./db";

export interface ServerConfig {
  push: boolean;
  scheduling: boolean;
  publicKey: string | null;
}

let configPromise: Promise<ServerConfig> | null = null;

export function getServerConfig(): Promise<ServerConfig> {
  configPromise ??= fetch("/api/push/config")
    .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
    .then((config: ServerConfig) => {
      // Only remember a fully set-up server, so adding keys later is picked up
      // without a reload.
      if (!config.scheduling) configPromise = null;
      return config;
    })
    .catch(() => {
      configPromise = null;
      return { push: false, scheduling: false, publicKey: null };
    });
  return configPromise;
}

export function notificationsSupported() {
  return typeof window !== "undefined" && "Notification" in window && "serviceWorker" in navigator;
}

export function pushSupported() {
  return notificationsSupported() && "PushManager" in window;
}

function urlBase64ToUint8Array(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

const ENDPOINT_KEY = "ma:push-endpoint";

/** Returns the push subscription, creating one if permission is granted. */
export async function getSubscription(create = true): Promise<PushSubscription | null> {
  if (!pushSupported() || Notification.permission !== "granted") return null;
  const config = await getServerConfig();
  if (!config.push || !config.publicKey) return null;
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub && create) {
    try {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(config.publicKey),
      });
    } catch (err) {
      console.warn("Push subscribe failed", err);
      return null;
    }
  }
  return sub;
}

export async function requestNotifications(): Promise<NotificationPermission> {
  if (!notificationsSupported()) return "denied";
  const result = await Notification.requestPermission();
  if (result === "granted") await syncAllPushes();
  return result;
}

function bodyFor(r: Reminder) {
  if (r.notes) return r.notes;
  if (r.transcript && r.transcript.trim().toLowerCase() !== r.title.trim().toLowerCase()) {
    return `You asked me: “${r.transcript.trim()}”`;
  }
  return "It's time — you asked me to remind you.";
}

function shouldSchedule(r: Reminder) {
  return Boolean(r.dueAt && !r.completedAt && r.dueAt > Date.now() - 60_000);
}

/** Make the server's queued push match the reminder's current state. */
export async function syncReminderPush(r: Reminder | undefined, id: string) {
  const config = await getServerConfig();
  if (!config.scheduling) return;

  if (!r || !shouldSchedule(r)) {
    if (r?.pushScheduled === false) return;
    await fetch("/api/reminders/schedule", {
      method: "DELETE",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id }),
    }).catch(() => {});
    if (r) await db.reminders.update(id, { pushScheduled: false });
    return;
  }

  const sub = await getSubscription();
  if (!sub) return;
  try {
    const res = await fetch("/api/reminders/schedule", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        subscription: sub.toJSON(),
        reminder: { id: r.id, title: r.title, body: bodyFor(r), dueAt: r.dueAt },
      }),
    });
    await db.reminders.update(id, { pushScheduled: res.ok });
  } catch {
    await db.reminders.update(id, { pushScheduled: false });
  }
}

/**
 * Arm pushes for every upcoming reminder that isn't armed yet — or all of them
 * if the browser handed us a new push subscription since last time.
 */
export async function syncAllPushes() {
  const config = await getServerConfig();
  if (!config.scheduling) return;
  const sub = await getSubscription();
  if (!sub) return;

  const changed = localStorage.getItem(ENDPOINT_KEY) !== sub.endpoint;
  const all = await db.reminders.toArray();
  const pending = all.filter((r) => shouldSchedule(r) && (changed || !r.pushScheduled));
  for (const r of pending) await syncReminderPush(r, r.id);
  localStorage.setItem(ENDPOINT_KEY, sub.endpoint);
}

export async function sendTestNotification(): Promise<"push" | "local" | "unavailable"> {
  const sub = await getSubscription();
  if (sub) {
    const res = await fetch("/api/push/test", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ subscription: sub.toJSON() }),
    });
    if (res.ok) return "push";
  }
  if (notificationsSupported() && Notification.permission === "granted") {
    const reg = await navigator.serviceWorker.ready;
    await reg.showNotification("You're all set ✨", {
      body: "Notifications from My Assistant are working.",
      icon: "/icons/icon-192.png",
      badge: "/icons/badge-96.png",
      tag: "test",
    });
    return "local";
  }
  return "unavailable";
}

export async function showLocalReminder(r: Reminder) {
  if (!notificationsSupported() || Notification.permission !== "granted") return false;
  const reg = await navigator.serviceWorker.ready;
  await reg.showNotification(r.title, {
    body: bodyFor(r),
    icon: "/icons/icon-192.png",
    badge: "/icons/badge-96.png",
    tag: `reminder-${r.id}`,
    requireInteraction: true,
    data: { id: r.id, dueAt: r.dueAt, url: `/?focus=${r.id}` },
    // @ts-expect-error -- actions are supported by Chromium, ignored elsewhere
    actions: [
      { action: "done", title: "Mark done" },
      { action: "snooze", title: "Snooze 10 min" },
    ],
  });
  return true;
}
