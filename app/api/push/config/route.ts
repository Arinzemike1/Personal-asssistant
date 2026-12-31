import { connection } from "next/server";
import { isPushConfigured, isSchedulingConfigured, vapidPublicKey } from "@/lib/server/push";

export async function GET() {
  await connection();
  return Response.json({
    push: isPushConfigured(),
    scheduling: isSchedulingConfigured(),
    publicKey: isPushConfigured() ? vapidPublicKey() : null,
  });
}
