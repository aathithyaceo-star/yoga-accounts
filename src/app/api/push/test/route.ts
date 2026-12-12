import { currentUser } from "@/lib/auth";
import { pushToMember } from "@/lib/push";

export async function POST() {
  const user = await currentUser();
  if (!user) return new Response("Not logged in", { status: 401 });
  const n = await pushToMember(user.id, { title: "YOGA test", body: "Notifications are working.", url: "/alerts" });
  return n > 0 ? Response.json({ ok: true }) : new Response("No device", { status: 404 });
}
