import { runDaily } from "@/lib/services/jobs";
import { ensureSchema } from "@/lib/db";

export const maxDuration = 60;

/** Called once a day by Vercel Cron (see vercel.json). Vercel sends the CRON_SECRET as a bearer token. */
export async function GET(req: Request) {
  // With CRON_SECRET set, Vercel sends it as a bearer token. Without it, only Vercel's cron agent is accepted.
  // Either way the job runs at most once a day, so an extra call can't send extra reminders.
  const secret = process.env.CRON_SECRET;
  const ok = secret ? req.headers.get("authorization") === `Bearer ${secret}` : (req.headers.get("user-agent") ?? "").startsWith("vercel-cron");
  if (!ok) return new Response("Unauthorized", { status: 401 });
  await ensureSchema();
  const result = await runDaily();
  return Response.json(result);
}
