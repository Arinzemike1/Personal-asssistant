import {
  cancelReminder,
  errorDetail,
  isLocalAddress,
  LOCAL_ADDRESS_HINT,
  publicBaseUrl,
  isSchedulingConfigured,
  parseReminder,
  parseSubscription,
  pushStatusCode,
  queueReminder,
  sendReminderPush,
} from "@/lib/server/push";

// Schedules (or reschedules) the push for one reminder. The server keeps no
// state: the subscription and reminder ride along inside the queued message.
export async function POST(req: Request) {
  if (!isSchedulingConfigured()) {
    return Response.json({ error: "Scheduling is not configured" }, { status: 503 });
  }
  const body = await req.json().catch(() => null);
  const sub = parseSubscription(body?.subscription);
  const reminder = parseReminder(body?.reminder);
  if (!sub || !reminder) return Response.json({ error: "Invalid request" }, { status: 400 });

  await cancelReminder(reminder.id).catch(() => {});

  // Already due (or within a few seconds): send right away.
  if (reminder.dueAt <= Date.now() + 5_000) {
    try {
      await sendReminderPush(sub, reminder);
      return Response.json({ scheduled: true, sent: true });
    } catch (err) {
      return Response.json(
        { error: `The push service rejected the notification: ${errorDetail(err)}`, status: pushStatusCode(err) },
        { status: 502 },
      );
    }
  }

  if (isLocalAddress(publicBaseUrl(req))) {
    return Response.json({ error: LOCAL_ADDRESS_HINT }, { status: 400 });
  }

  try {
    const messageId = await queueReminder(req, sub, reminder);
    return Response.json({ scheduled: true, messageId });
  } catch (err) {
    console.error("QStash publish failed", err);
    return Response.json({ error: `QStash refused the reminder: ${errorDetail(err)}` }, { status: 502 });
  }
}

export async function DELETE(req: Request) {
  if (!isSchedulingConfigured()) return Response.json({ ok: true });
  const body = await req.json().catch(() => null);
  const id = typeof body?.id === "string" && /^[A-Za-z0-9-]{8,64}$/.test(body.id) ? body.id : null;
  if (!id) return Response.json({ error: "Invalid id" }, { status: 400 });
  try {
    await cancelReminder(id);
    return Response.json({ ok: true });
  } catch (err) {
    console.error("QStash cancel failed", err);
    return Response.json({ error: "Could not cancel" }, { status: 502 });
  }
}
