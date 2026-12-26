import { db, ensureSchema } from "../db";
import { cycleName, previousCycle } from "../dates";
import { rentForStay, SHORT_STAY_DAYS } from "../domain/short-stay";
import { inr } from "../money";
import { admins, audit, notifySoon } from "../notify";
import { getSettings } from "../settings";
import { balanceOf } from "./ledger";

export type RentRequest = { id: string; days_stayed: number; new_amount: number; status: "pending" | "approved" | "rejected"; admin_note: string };
export type ShortStay = { cycle: string; stay_month: string; rent: number; request: RentRequest | null };

async function latestCharge(memberId: string) {
  const [c] = await db()<{ id: string; cycle: string; amount: number }[]>`
    select id, cycle, amount from rent_charges where member_id = ${memberId} order by cycle desc limit 1`;
  return c ?? null;
}

/** The member's latest rent and the last request they made about it. Null when they have no rent yet. */
export async function shortStayFor(memberId: string): Promise<ShortStay | null> {
  await ensureSchema();
  const c = await latestCharge(memberId);
  if (!c) return null;
  const [request] = await db()<RentRequest[]>`
    select id, days_stayed, new_amount, status, admin_note from rent_requests
     where charge_id = ${c.id} and status <> 'withdrawn' order by created_at desc limit 1`;
  return { cycle: c.cycle, stay_month: previousCycle(c.cycle), rent: c.amount, request: request ?? null };
}

/** A resident asks for the short-stay rent on their latest rent, whether or not they have paid it. */
export async function requestShortStay(memberId: string, cycle: string, days: number, note: string) {
  await ensureSchema();
  const c = await latestCharge(memberId);
  if (!c) throw new Error("You don't have any rent to change yet.");
  // The page may have been open since before the next month's rent was added.
  if (c.cycle !== cycle) throw new Error("A new month's rent has been added. Please refresh and try again.");
  if (!Number.isInteger(days) || days < 0 || days > 31) throw new Error("Please enter how many days you stayed.");
  const amount = rentForStay(days, await getSettings());
  if (amount === null) throw new Error(`The lower rent is for people who stayed ${SHORT_STAY_DAYS} days or less.`);
  if (amount >= c.amount) throw new Error(`Your rent is already ${inr(c.amount)}, so there is nothing to reduce.`);
  const sql = db();
  const stayMonth = previousCycle(c.cycle);
  const [row] = await sql<{ id: string }[]>`
    insert into rent_requests (charge_id, member_id, stay_month, days_stayed, old_amount, new_amount, note)
    values (${c.id}, ${memberId}, ${stayMonth}, ${days}, ${c.amount}, ${amount}, ${note.trim()})
    on conflict (charge_id) where status = 'pending' do nothing
    returning id`;
  if (!row) throw new Error("You have already asked. The accounts team will look at it soon.");
  const [m] = await sql<{ name: string }[]>`select name from members where id = ${memberId}`;
  await notifySoon(await admins(), {
    kind: "admin", title: `${m?.name ?? "A resident"} asks for ${inr(amount)} rent`,
    body: `Stayed ${dayCount(days)} in ${cycleName(stayMonth)}. Tap to review.`, url: "/admin/rent-requests",
  });
  return row.id;
}

export async function withdrawShortStay(memberId: string, id: string) {
  // No error when it was decided a moment ago: the page refreshes and shows the decision.
  await db()`update rent_requests set status = 'withdrawn', decided_at = now()
              where id = ${id} and member_id = ${memberId} and status = 'pending'`;
}

/**
 * Approving changes the amount of that month's rent, so whatever they already paid still counts:
 * a part payment leaves less to pay, and anything over the new rent carries forward as credit.
 */
export async function decideShortStay(actorId: string, id: string, decision: "approved" | "rejected", note: string) {
  await ensureSchema();
  const r = await db().begin(async (tx) => {
    const [q] = await tx<{ member_id: string; charge_id: string; cycle: string; stay_month: string; days_stayed: number; new_amount: number }[]>`
      update rent_requests q set status = ${decision}, admin_note = ${note.trim()}, decided_by = ${actorId}, decided_at = now()
        from rent_charges c
       where q.id = ${id} and q.status = 'pending' and c.id = q.charge_id
      returning q.member_id, q.charge_id, c.cycle, q.stay_month, q.days_stayed, q.new_amount`;
    if (!q) throw new Error("This request has already been decided or withdrawn.");
    if (decision === "approved") {
      const res = await tx`
        update rent_charges set amount = ${q.new_amount}, note = ${`Rent ${cycleName(q.cycle)} (stayed ${dayCount(q.days_stayed)} in ${cycleName(q.stay_month)})`}
         where id = ${q.charge_id} and amount > ${q.new_amount}`;
      if (res.count === 0) throw new Error("This rent is already that low.");
    }
    return q;
  });
  await audit(actorId, `rent_request_${decision}`, "rent_requests", id, { chargeId: r.charge_id, amount: r.new_amount });
  if (decision === "rejected") {
    await notifySoon([r.member_id], { kind: "rent", title: "Lower rent not approved", body: note.trim() || `Your rent for ${cycleName(r.cycle)} stays the same. Please check with the accounts team.`, url: "/" });
    return;
  }
  const { balance } = await balanceOf(r.member_id);
  await notifySoon([r.member_id], {
    kind: "rent", title: `Your ${cycleName(r.cycle)} rent is now ${inr(r.new_amount)}`,
    body: balance > 0 ? `You have ${inr(balance)} left to pay.` : balance < 0 ? `You have ${inr(balance)} extra, which carries forward to your next rent.` : "Nothing left to pay. Thank you!",
    url: balance > 0 ? "/pay" : "/",
  });
}

export type PendingRentRequest = {
  id: string; name: string; cycle: string; stay_month: string; days_stayed: number; note: string;
  rent: number; new_amount: number; balance: number; pending: number;
};

export async function pendingRentRequests() {
  await ensureSchema();
  return db()<PendingRentRequest[]>`
    select q.id, m.name, c.cycle, q.stay_month, q.days_stayed, q.note, c.amount as rent, q.new_amount,
           coalesce(b.balance, 0) as balance, coalesce(b.pending, 0) as pending
      from rent_requests q join members m on m.id = q.member_id join rent_charges c on c.id = q.charge_id
      left join member_balances b on b.member_id = q.member_id
     where q.status = 'pending' order by q.created_at`;
}

export type DecidedRentRequest = { id: string; name: string; cycle: string; days_stayed: number; old_amount: number; new_amount: number; status: string };

export async function decidedRentRequests() {
  await ensureSchema();
  return db()<DecidedRentRequest[]>`
    select q.id, m.name, c.cycle, q.days_stayed, q.old_amount, q.new_amount, q.status
      from rent_requests q join members m on m.id = q.member_id join rent_charges c on c.id = q.charge_id
     where q.status in ('approved', 'rejected') order by q.decided_at desc limit 30`;
}

export function dayCount(n: number): string {
  return `${n} day${n === 1 ? "" : "s"}`;
}
