import {
  deliverPath,
  isSchedulingConfigured,
  parseReminder,
  parseSubscription,
  publicBaseUrl,
  pushStatusCode,
  queueReminder,
  receiver,
  sendReminderPush,
} from "@/lib/server/push";

// Called by QStash when a reminder's time arrives.
export async function POST(req: Request) {
  if (!isSchedulingConfigured()) return new Response("Not configured", { status: 503 });

  const raw = await req.text();
  const signature = req.headers.get("upstash-signature") ?? "";
  try {
    await receiver().verify({ signature, body: raw, url: `${publicBaseUrl(req)}${deliverPath}` });
  } catch {
    return new Response("Invalid signature", { status: 401 });
  }

  const body = JSON.parse(raw);
  const sub = parseSubscription(body?.subscription);
  const reminder = parseReminder(body?.reminder);
  if (!sub || !reminder) return new Response("Bad payload", { status: 400 });

  // Further out than one message can wait: queue the next hop.
  if (reminder.dueAt - Date.now() > 60_000) {
    await queueReminder(req, sub, reminder);
    return Response.json({ hopped: true });
  }

  try {
    await sendReminderPush(sub, reminder);
    return Response.json({ sent: true });
  } catch (err) {
    const status = pushStatusCode(err);
    // Subscription is gone: retrying will never succeed.
    if (status === 404 || status === 410) return Response.json({ expired: true });
    console.error("Push failed", status, err);
    return new Response("Push failed", { status: 502 });
  }
}
