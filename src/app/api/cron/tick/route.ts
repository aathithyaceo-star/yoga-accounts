import { timingSafeEqual } from "node:crypto";
import { runTick, tickToken } from "@/lib/services/service-jobs";

export const maxDuration = 60;

/** Called by the database's scheduler when a service reminder is due (see ensureTicker). */
export async function GET(req: Request) {
  const got = Buffer.from(req.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${tickToken()}`);
  if (got.length !== want.length || !timingSafeEqual(got, want)) return new Response("Unauthorized", { status: 401 });
  return Response.json(await runTick());
}
