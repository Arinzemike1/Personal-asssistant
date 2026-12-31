import "server-only";
import * as webpush from "web-push";
import type { PushSubscription } from "web-push";
import { Client, Receiver } from "@upstash/qstash";

export interface ReminderPayload {
  id: string;
  title: string;
  body?: string;
  dueAt: number;
}

const DAY = 24 * 60 * 60 * 1000;

export function vapidPublicKey() {
  return process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? process.env.VAPID_PUBLIC_KEY ?? "";
}

export function isPushConfigured() {
  return Boolean(vapidPublicKey() && process.env.VAPID_PRIVATE_KEY);
}

export function isSchedulingConfigured() {
  return Boolean(
    isPushConfigured() &&
      process.env.QSTASH_TOKEN &&
      process.env.QSTASH_CURRENT_SIGNING_KEY &&
      process.env.QSTASH_NEXT_SIGNING_KEY,
  );
}

/** Longest delay one QStash message may carry; longer reminders hop. */
export function maxDelayMs() {
  const days = Number(process.env.QSTASH_MAX_DELAY_DAYS ?? 7);
  return Math.max(1, Number.isFinite(days) ? days : 7) * DAY - 60 * 60 * 1000;
}

let vapidReady = false;
function ensureVapid() {
  if (vapidReady) return;
  webpush.setVapidDetails(
    process.env.VAPID_SUBJECT ?? "mailto:admin@example.com",
    vapidPublicKey(),
    process.env.VAPID_PRIVATE_KEY!,
  );
  vapidReady = true;
}

export function qstash() {
  return new Client({
    token: process.env.QSTASH_TOKEN!,
    baseUrl: process.env.QSTASH_URL || undefined,
  });
}

export function receiver() {
  return new Receiver({
    currentSigningKey: process.env.QSTASH_CURRENT_SIGNING_KEY!,
    nextSigningKey: process.env.QSTASH_NEXT_SIGNING_KEY!,
  });
}

/** The public origin QStash calls back. Must match between publish and verify. */
export function publicBaseUrl(req: Request) {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/$/, "");
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  }
  return new URL(req.url).origin;
}

export const deliverPath = "/api/push/deliver";

export function labelFor(id: string) {
  return `reminder-${id}`;
}

// Only real browser push services: keeps these open endpoints from being used
// to POST at arbitrary URLs.
const PUSH_HOSTS = [
  "fcm.googleapis.com",
  "android.googleapis.com",
  "updates.push.services.mozilla.com",
  "push.services.mozilla.com",
  "web.push.apple.com",
  "push.apple.com",
  "notify.windows.com",
];

export function parseSubscription(input: unknown): PushSubscription | null {
  if (!input || typeof input !== "object") return null;
  const s = input as Record<string, unknown>;
  const keys = s.keys as Record<string, unknown> | undefined;
  if (typeof s.endpoint !== "string" || !keys) return null;
  if (typeof keys.p256dh !== "string" || typeof keys.auth !== "string") return null;
  let url: URL;
  try {
    url = new URL(s.endpoint);
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  const host = url.hostname;
  if (!PUSH_HOSTS.some((h) => host === h || host.endsWith(`.${h}`))) return null;
  return { endpoint: s.endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } };
}

export function parseReminder(input: unknown): ReminderPayload | null {
  if (!input || typeof input !== "object") return null;
  const r = input as Record<string, unknown>;
  if (typeof r.id !== "string" || !/^[A-Za-z0-9-]{8,64}$/.test(r.id)) return null;
  if (typeof r.title !== "string" || !r.title.trim()) return null;
  if (typeof r.dueAt !== "number" || !Number.isFinite(r.dueAt)) return null;
  return {
    id: r.id,
    title: r.title.slice(0, 200),
    body: typeof r.body === "string" ? r.body.slice(0, 400) : undefined,
    dueAt: r.dueAt,
  };
}

export async function sendReminderPush(sub: PushSubscription, r: ReminderPayload) {
  ensureVapid();
  return webpush.sendNotification(
    sub,
    JSON.stringify({ type: "reminder", ...r }),
    { TTL: 6 * 60 * 60, urgency: "high", topic: r.id.replace(/-/g, "").slice(0, 32) },
  );
}

export async function sendTestPush(sub: PushSubscription) {
  ensureVapid();
  return webpush.sendNotification(
    sub,
    JSON.stringify({
      type: "test",
      title: "You're all set ✨",
      body: "Notifications from My Assistant are working.",
    }),
    { TTL: 60, urgency: "high" },
  );
}

/** Queue the push with QStash, hopping when the reminder is further out than one message can wait. */
export async function queueReminder(
  req: Request,
  sub: PushSubscription,
  r: ReminderPayload,
) {
  const fireAt = Math.min(r.dueAt, Date.now() + maxDelayMs());
  const { messageId } = await qstash().publishJSON({
    url: `${publicBaseUrl(req)}${deliverPath}`,
    body: { subscription: sub, reminder: r },
    notBefore: Math.floor(fireAt / 1000),
    label: labelFor(r.id),
    retries: 3,
  });
  return messageId;
}

export async function cancelReminder(id: string) {
  await qstash().messages.cancel({ filter: { label: labelFor(id) } });
}

export function pushStatusCode(err: unknown) {
  return typeof err === "object" && err && "statusCode" in err
    ? Number((err as { statusCode: unknown }).statusCode)
    : undefined;
}
