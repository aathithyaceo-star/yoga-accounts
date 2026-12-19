import { db } from "../db";
import { computeShares, netPairs, type SplitMode } from "../domain/splits";
import { getSettings } from "../settings";
import { audit, notifySoon } from "../notify";
import { inr, round2 } from "../money";

export async function createSplit(actorId: string, s: { payerId: string; description: string; total: number; spent_on: string; mode: SplitMode; people: string[]; values: Record<string, number> }) {
  if (!s.description.trim()) throw new Error("Please say what it was for.");
  const sql = db();
  const ids = [...new Set([...s.people, s.payerId])];
  const found = await sql<{ id: string; name: string }[]>`select id, name from members where id in ${sql(ids)} and active and is_resident`;
  if (found.length !== ids.length) throw new Error("Shared expenses are only between residents.");
  const shares = computeShares(round2(s.total), s.mode, s.people, s.payerId, s.values);
  const settings = await getSettings();
  const openStatus = settings.split_default_settlement === "rent" ? "via_rent" : "open";
  const splitId = await sql.begin(async (tx) => {
    const [row] = await tx<{ id: string }[]>`
      insert into splits (payer_id, description, total, spent_on, mode, created_by)
      values (${s.payerId}, ${s.description.trim()}, ${round2(s.total)}, ${s.spent_on}, ${s.mode}, ${actorId}) returning id`;
    for (const [memberId, amount] of Object.entries(shares)) {
      if (memberId !== s.payerId && !(amount > 0)) continue;
      await tx`insert into split_shares (split_id, member_id, amount, status, updated_by)
               values (${row.id}, ${memberId}, ${amount}, ${memberId === s.payerId ? "self" : openStatus}, ${actorId})`;
    }
    return row.id;
  });
  const payer = found.find((f) => f.id === s.payerId)!;
  await Promise.all(Object.entries(shares)
    .filter(([memberId, amount]) => memberId !== s.payerId && amount > 0)
    .map(([memberId, amount]) => notifySoon([memberId], { kind: "split", title: `You owe ${payer.name} ${inr(amount)}`, body: `For ${s.description.trim()}`, url: "/splits" })));
  return splitId;
}

async function shareWithSplit(shareId: string) {
  const [r] = await db()<{ member_id: string; amount: number; status: string; payer_id: string; description: string; cancelled_at: string | null }[]>`
    select sh.member_id, sh.amount, sh.status, s.payer_id, s.description, s.cancelled_at
      from split_shares sh join splits s on s.id = sh.split_id where sh.id = ${shareId}`;
  if (!r || r.cancelled_at) throw new Error("Not found.");
  return r;
}

export async function markSharePaid(actorId: string, shareId: string) {
  const r = await shareWithSplit(shareId);
  if (r.member_id !== actorId) throw new Error("Only the person who owes can mark this as paid.");
  if (r.status !== "open") throw new Error("This share is already settled or marked.");
  await db()`update split_shares set status = 'marked_paid', updated_by = ${actorId}, updated_at = now() where id = ${shareId}`;
  await notifySoon([r.payer_id], { kind: "split", title: `Got paid ${inr(r.amount)}?`, body: `Someone marked their share of "${r.description}" as paid. Tap to confirm.`, url: "/splits" });
}

export async function confirmShare(actorId: string, shareId: string, isAdmin: boolean) {
  const r = await shareWithSplit(shareId);
  if (r.payer_id !== actorId && !isAdmin) throw new Error("Only the person who paid can confirm.");
  if (r.status !== "open" && r.status !== "marked_paid") throw new Error("This share is already settled.");
  await db()`update split_shares set status = 'settled', updated_by = ${actorId}, updated_at = now() where id = ${shareId}`;
}

export async function shareViaRent(actorId: string, shareId: string) {
  const r = await shareWithSplit(shareId);
  if (r.status !== "open" && r.status !== "marked_paid") throw new Error("This share is already settled.");
  await db()`update split_shares set status = 'via_rent', updated_by = ${actorId}, updated_at = now() where id = ${shareId}`;
  await audit(actorId, "share_via_rent", "split_shares", shareId);
  await notifySoon([r.member_id], { kind: "split", title: `${inr(r.amount)} moved to your rent`, body: `Your share of "${r.description}" will be paid with rent.`, url: "/" });
  await notifySoon([r.payer_id], { kind: "split", title: `${inr(r.amount)} taken off your rent`, body: `For "${r.description}".`, url: "/" });
}

export async function cancelSplit(actorId: string, splitId: string, isAdmin: boolean) {
  const sql = db();
  const [s] = await sql<{ created_by: string; payer_id: string }[]>`select created_by, payer_id from splits where id = ${splitId} and cancelled_at is null`;
  if (!s) throw new Error("Not found.");
  if (!isAdmin && s.created_by !== actorId && s.payer_id !== actorId) throw new Error("Only the person who added it can delete it.");
  const [done] = await sql`select 1 from split_shares where split_id = ${splitId} and status in ('settled', 'via_rent')`;
  if (done && !isAdmin) throw new Error("Someone has already settled a share. Ask an admin to delete it.");
  await sql`update splits set cancelled_at = now() where id = ${splitId}`;
  await audit(actorId, "cancel_split", "splits", splitId);
}

export type SplitView = {
  id: string; description: string; total: number; spent_on: string; payer_id: string; payer_name: string; created_by: string;
  shares: { id: string; member_id: string; name: string; amount: number; status: string }[];
};

export async function splitsFor(memberId: string, limit = 60): Promise<SplitView[]> {
  const sql = db();
  const splits = await sql<Omit<SplitView, "shares">[]>`
    select s.id, s.description, s.total, s.spent_on, s.payer_id, p.name as payer_name, s.created_by
      from splits s join members p on p.id = s.payer_id
     where s.cancelled_at is null
       and (s.payer_id = ${memberId} or exists (select 1 from split_shares x where x.split_id = s.id and x.member_id = ${memberId}))
     order by s.spent_on desc, s.created_at desc limit ${limit}`;
  if (!splits.length) return [];
  const shares = await sql<(SplitView["shares"][number] & { split_id: string })[]>`
    select sh.id, sh.split_id, sh.member_id, m.name, sh.amount, sh.status
      from split_shares sh join members m on m.id = sh.member_id where sh.split_id in ${sql(splits.map((s) => s.id))} order by m.name`;
  return splits.map((s) => ({ ...s, shares: shares.filter((x) => x.split_id === s.id) }));
}

/** Who this member owes and who owes them, netted per person (open shares only). */
export async function balancesWithOthers(memberId: string) {
  const sql = db();
  const rows = await sql<{ from_id: string; to_id: string; amount: number }[]>`
    select sh.member_id as from_id, s.payer_id as to_id, sh.amount
      from split_shares sh join splits s on s.id = sh.split_id
     where s.cancelled_at is null and sh.status in ('open', 'marked_paid')
       and (sh.member_id = ${memberId} or s.payer_id = ${memberId})`;
  const net = netPairs(rows.map((r) => ({ from: r.from_id, to: r.to_id, amount: r.amount })));
  const ids = [...new Set(net.flatMap((n) => [n.from, n.to]))];
  const names = ids.length ? await sql<{ id: string; name: string }[]>`select id, name from members where id in ${sql(ids)}` : [];
  const nameOf = (id: string) => names.find((n) => n.id === id)?.name ?? "";
  return {
    iOwe: net.filter((n) => n.from === memberId).map((n) => ({ id: n.to, name: nameOf(n.to), amount: n.amount })),
    owedToMe: net.filter((n) => n.to === memberId).map((n) => ({ id: n.from, name: nameOf(n.from), amount: n.amount })),
  };
}
