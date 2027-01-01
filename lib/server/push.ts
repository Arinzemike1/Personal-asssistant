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

/**
 * Read a server setting at request time. Reading by a variable name keeps
 * Next.js from baking NEXT_PUBLIC_* values in at build time, and stray quotes
 * or spaces pasted into a hosting dashboard are ignored.
 */
export function env(name: string): string | undefined {
  const raw = process.env[name];
  if (raw === undefined) return undefined;
  const clean = raw.trim().replace(/^(["'])(.*)\1$/, "$2").trim();
  return clean || undefined;
}

export function vapidPublicKey() {
  return env("NEXT_PUBLIC_VAPID_PUBLIC_KEY") ?? env("VAPID_PUBLIC_KEY") ?? "";
}

export function isPushConfigured() {
  return Boolean(vapidPublicKey() && env("VAPID_PRIVATE_KEY"));
}

export function isSchedulingConfigured() {
  return Boolean(
    isPushConfigured() &&
      env("QSTASH_TOKEN") &&
      env("QSTASH_CURRENT_SIGNING_KEY") &&
      env("QSTASH_NEXT_SIGNING_KEY"),
  );
}

/** Longest delay one QStash message may carry; longer reminders hop. */
export function maxDelayMs() {
  const days = Number(env("QSTASH_MAX_DELAY_DAYS") ?? 7);
  return Math.max(1, Number.isFinite(days) ? days : 7) * DAY - 60 * 60 * 1000;
}

let vapidReady = false;
function ensureVapid() {
  if (vapidReady) return;
  webpush.setVapidDetails(
    env("VAPID_SUBJECT") ?? "mailto:admin@example.com",
    vapidPublicKey(),
    env("VAPID_PRIVATE_KEY")!,
  );
  vapidReady = true;
}

export function qstash() {
  return new Client({
    token: env("QSTASH_TOKEN")!,
    baseUrl: env("QSTASH_URL") || undefined,
  });
}

export function receiver() {
  return new Receiver({
    currentSigningKey: env("QSTASH_CURRENT_SIGNING_KEY")!,
    nextSigningKey: env("QSTASH_NEXT_SIGNING_KEY")!,
  });
}

/** The public origin QStash calls back. Must match between publish and verify. */
export function publicBaseUrl(req: Request) {
  const appUrl = env("APP_URL");
  if (appUrl) return appUrl.replace(/\/$/, "");
  if (env("VERCEL_PROJECT_PRODUCTION_URL")) {
    return `https://${env("VERCEL_PROJECT_PRODUCTION_URL")}`;
  }
  return new URL(req.url).origin;
}

export const deliverPath = "/api/push/deliver";

/** QStash runs in the cloud, so it can't call an address on your own computer. */
export function isLocalAddress(base: string) {
  const host = new URL(base).hostname;
  return host === "localhost" || host.endsWith(".localhost") || host === "127.0.0.1" || host === "[::1]" || host === "::1";
}

export const LOCAL_ADDRESS_HINT =
  "QStash can't deliver to your computer (localhost), so closed-app reminders only work on the deployed app. To test locally, set APP_URL to a public tunnel URL.";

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

/* ---------- Diagnostics (Settings → Check setup) ---------- */

export type CheckLevel = "ok" | "warn" | "fail";
export interface Check {
  id: string;
  label: string;
  level: CheckLevel;
  detail: string;
}

/** A readable reason from a QStash / fetch error. Never includes secrets. */
export function errorDetail(err: unknown) {
  if (err && typeof err === "object") {
    const e = err as { status?: unknown; statusCode?: unknown; body?: unknown };
    const status = Number(e.status ?? e.statusCode) || undefined;
    const message = err instanceof Error ? err.message : String(err);
    // web-push puts the push service's reason (e.g. Apple's BadJwtToken) in body.
    const body = typeof e.body === "string" && e.body.trim() ? ` — ${e.body.trim().slice(0, 200)}` : "";
    return `${message}${body}${status ? ` (HTTP ${status})` : ""}`;
  }
  return String(err);
}

const SERVER_VARS = [
  "NEXT_PUBLIC_VAPID_PUBLIC_KEY",
  "VAPID_PRIVATE_KEY",
  "VAPID_SUBJECT",
  "QSTASH_TOKEN",
  "QSTASH_CURRENT_SIGNING_KEY",
  "QSTASH_NEXT_SIGNING_KEY",
  "QSTASH_URL",
  "APP_URL",
];

export async function runChecks(req: Request): Promise<Check[]> {
  const checks: Check[] = [];

  // 1. Variables present, and not pasted with quotes or spaces (hosting
  //    dashboards keep those as part of the value, unlike .env files).
  const required = SERVER_VARS.slice(0, 6);
  const missing = required.filter((k) => !env(k));
  const messy = SERVER_VARS.filter((k) => {
    const v = process.env[k];
    return v !== undefined && /^\s|\s$|^["']|["']$/.test(v);
  });
  checks.push({
    id: "env",
    label: "Server settings",
    level: missing.length ? "fail" : messy.length ? "warn" : "ok",
    detail: [
      missing.length &&
        `This server can't see: ${missing.join(", ")}. In Vercel → Settings → Environment Variables, add them with the Production box ticked, then redeploy (changes only apply to new deployments).`,
      messy.length &&
        `These have quotes or spaces around the value: ${messy.join(", ")}. They're ignored, but it's cleaner to paste the bare value.`,
    ]
      .filter(Boolean)
      .join(" ") || "All required variables are set.",
  });

  // 2. Push identity.
  const subject = env("VAPID_SUBJECT") ?? "";
  checks.push({
    id: "vapid",
    label: "Push keys",
    level: !isPushConfigured()
      ? "fail"
      : !/^(mailto:|https:)/.test(subject)
        ? "fail"
        : /example\.com/i.test(subject)
          ? "warn"
          : "ok",
    detail: !isPushConfigured()
      ? "VAPID keys are missing."
      : !/^(mailto:|https:)/.test(subject)
        ? "VAPID_SUBJECT must start with mailto: or https:."
        : /example\.com/i.test(subject)
          ? "VAPID_SUBJECT is still the placeholder. Set it to mailto:<your email> — Apple can reject placeholder contacts."
          : "Keys and contact look valid.",
  });

  if (!isSchedulingConfigured()) return checks;

  // 3. QStash accepts our token at this region's URL.
  const qstashUrl = env("QSTASH_URL") || "https://qstash.upstash.io";
  try {
    await qstash().schedules.list();
    checks.push({ id: "qstash", label: "QStash account", level: "ok", detail: `Connected (${new URL(qstashUrl).host}).` });
  } catch (err) {
    checks.push({
      id: "qstash",
      label: "QStash account",
      level: "fail",
      detail: `QStash refused the request: ${errorDetail(err)}. Check QSTASH_TOKEN, and that QSTASH_URL matches the URL on your QStash page (currently ${new URL(qstashUrl).host}).`,
    });
  }

  // 4. QStash can reach the delivery route. An unsigned call should get our
  //    own "Invalid signature" answer; anything else means something sits in
  //    the way (deployment protection, wrong domain, …).
  const callback = `${publicBaseUrl(req)}${deliverPath}`;
  if (isLocalAddress(callback)) {
    checks.push({ id: "callback", label: "Delivery address", level: "warn", detail: LOCAL_ADDRESS_HINT });
    return checks;
  }
  try {
    const res = await fetch(callback, {
      method: "POST",
      body: "{}",
      redirect: "manual",
      signal: AbortSignal.timeout(8000),
    });
    const text = await res.text().catch(() => "");
    const ours = res.status === 401 && text.includes("Invalid signature");
    checks.push({
      id: "callback",
      label: "Delivery address",
      level: ours ? "ok" : "fail",
      detail: ours
        ? `QStash will call ${callback}.`
        : res.status >= 300 && res.status < 400
          ? `${callback} redirects (HTTP ${res.status}) — usually Vercel Deployment Protection. Turn it off for production or set APP_URL to a public domain.`
          : res.status === 401 || res.status === 403
            ? `${callback} is behind a login (HTTP ${res.status}) — usually Vercel Deployment Protection. Turn it off for production or set APP_URL to a public domain.`
            : res.status === 404
              ? `${callback} wasn't found. Set APP_URL to the address you open the app at.`
              : `${callback} answered HTTP ${res.status}.`,
    });
  } catch (err) {
    checks.push({
      id: "callback",
      label: "Delivery address",
      level: "fail",
      detail: `Couldn't reach ${callback}: ${errorDetail(err)}. Set APP_URL to the public address of the app.`,
    });
  }

  return checks;
}
