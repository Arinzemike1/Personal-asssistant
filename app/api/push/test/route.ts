import { isPushConfigured, parseSubscription, pushStatusCode, sendTestPush } from "@/lib/server/push";

export async function POST(req: Request) {
  if (!isPushConfigured()) {
    return Response.json({ error: "Push is not configured on the server" }, { status: 503 });
  }
  const body = await req.json().catch(() => null);
  const sub = parseSubscription(body?.subscription);
  if (!sub) return Response.json({ error: "Invalid subscription" }, { status: 400 });
  try {
    await sendTestPush(sub);
    return Response.json({ ok: true });
  } catch (err) {
    const status = pushStatusCode(err);
    return Response.json(
      { error: "Push service rejected the notification", status },
      { status: status === 404 || status === 410 ? 410 : 502 },
    );
  }
}
