import { connection } from "next/server";
import { runChecks } from "@/lib/server/push";

// Settings → "Check setup". Reports which step of background delivery is
// broken, without revealing any secret values.
export async function GET(req: Request) {
  await connection();
  return Response.json({ checks: await runChecks(req) });
}
