import { runDaily } from "@/lib/services/jobs";

export const maxDuration = 60;

/** Called once a day by Vercel Cron (see vercel.json). Vercel sends the CRON_SECRET as a bearer token. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return new Response("Unauthorized", { status: 401 });
  const result = await runDaily();
  return Response.json(result);
}
