import { currentUser } from "@/lib/auth";
import { removePushSubscription, savePushSubscription } from "@/lib/services/members";

export async function POST(req: Request) {
  const user = await currentUser();
  if (!user) return new Response("Not logged in", { status: 401 });
  const sub = await req.json().catch(() => null);
  if (!sub?.endpoint || !sub?.keys?.p256dh || !sub?.keys?.auth || !String(sub.endpoint).startsWith("https://")) {
    return new Response("Bad subscription", { status: 400 });
  }
  await savePushSubscription(user.id, sub, req.headers.get("user-agent")?.slice(0, 300) ?? "");
  return Response.json({ ok: true });
}

/** Turned off, or logging out (when the session may already be gone, so no login is needed). */
export async function DELETE(req: Request) {
  const body = await req.json().catch(() => null);
  if (typeof body?.endpoint !== "string") return new Response("Bad request", { status: 400 });
  await removePushSubscription(body.endpoint);
  return Response.json({ ok: true });
}
