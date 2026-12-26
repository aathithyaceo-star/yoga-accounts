import { currentUser } from "@/lib/auth";
import { recordDiag } from "@/lib/diag";

/** Phones report freezes, slow loads and errors here (see components/diag.tsx). Signed-in people only. */
export async function POST(req: Request) {
  let user;
  try { user = await currentUser(); } catch { return new Response(null, { status: 503 }); } // phone keeps them and retries
  if (!user) return new Response(null, { status: 204 });
  const text = (await req.text()).slice(0, 20_000);
  let events: unknown;
  try { events = JSON.parse(text); } catch { return new Response(null, { status: 400 }); }
  const list = (Array.isArray(events) ? events : [events]).slice(0, 20) as Record<string, unknown>[];
  const ua = req.headers.get("user-agent") ?? "";
  for (const e of list) {
    await recordDiag({ kind: String(e.kind ?? "unknown"), page: String(e.page ?? ""), detail: String(e.detail ?? ""), ms: e.ms as number, member_id: user.id, ua });
  }
  return new Response(null, { status: 204 });
}
