import { currentUser } from "@/lib/auth";
import { readUpload } from "@/lib/storage";

/** Shows a screenshot or bill to its owner and to the accounts team only. */
export async function GET(_: Request, ctx: RouteContext<"/api/files/[...path]">) {
  const user = await currentUser();
  if (!user) return new Response("Not logged in", { status: 401 });
  const path = (await ctx.params).path.join("/");
  const [folder, owner] = path.split("/");
  if (!["proofs", "bills"].includes(folder) || path.includes("..")) return new Response("Not found", { status: 404 });
  if (!user.is_admin && owner !== user.id) return new Response("Forbidden", { status: 403 });
  const f = await readUpload(path);
  if (!f) return new Response("Not found", { status: 404 });
  // Each file has its own random name and never changes, so the phone can keep it for a month.
  return new Response(new Uint8Array(f.data), { headers: { "Content-Type": f.type, "Cache-Control": "private, max-age=2592000, immutable" } });
}
