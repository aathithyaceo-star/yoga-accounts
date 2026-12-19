import { db } from "../db";
import { cycleFor, cycleName, todayIST } from "../dates";
import { round2 } from "../money";
import { getSettings } from "../settings";
import { admins, audit, notifySoon } from "../notify";
import { inr } from "../money";

export type Balance = {
  member_id: string; charges: number; payments: number; pending: number; adjustments: number;
  reimb_credit: number; split_debit: number; split_credit: number; balance: number;
};

export async function balanceOf(memberId: string): Promise<Balance> {
  const [b] = await db()<Balance[]>`select * from member_balances where member_id = ${memberId}`;
  return b ?? { member_id: memberId, charges: 0, payments: 0, pending: 0, adjustments: 0, reimb_credit: 0, split_debit: 0, split_credit: 0, balance: 0 };
}

export async function latestCycle(): Promise<string | null> {
  const [r] = await db()<{ cycle: string | null }[]>`select max(cycle) as cycle from rent_charges`;
  return r?.cycle ?? null;
}

/** The day the latest rent round started (when its rent was added). */
export async function cycleStart(): Promise<string | null> {
  const [r] = await db()<{ d: string | null }[]>`
    select to_char(min(created_at at time zone 'Asia/Kolkata'), 'YYYY-MM-DD') as d
      from rent_charges where cycle = (select max(cycle) from rent_charges)`;
  return r?.d ?? null;
}

export type HistoryItem = { date: string; text: string; amount: number; pending?: boolean };

/** Everything that moved a member's rent balance, newest first. */
export async function rentHistory(memberId: string, limit = 80): Promise<HistoryItem[]> {
  const rows = await db()<HistoryItem[]>`
    select * from (
      select to_char(created_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD') as date,
             coalesce(nullif(note, ''), 'Rent') as text, amount, false as pending
        from rent_charges where member_id = ${memberId}
      union all
      select paid_on::text, 'Payment (' || upper(method) || case when status = 'pending' then ', waiting for confirmation' else '' end || ')',
             -amount, status = 'pending'
        from payments where member_id = ${memberId} and status <> 'rejected'
      union all
      select to_char(created_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD'), reason, amount, false
        from adjustments where member_id = ${memberId}
      union all
      select to_char(decided_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD'), 'Reimbursement taken off rent: ' || description, -amount, false
        from reimbursements where member_id = ${memberId} and status = 'approved' and settlement = 'rent'
      union all
      select to_char(sh.updated_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD'), 'Shared expense added to rent: ' || s.description, sh.amount, false
        from split_shares sh join splits s on s.id = sh.split_id
       where sh.member_id = ${memberId} and sh.status = 'via_rent' and s.cancelled_at is null
      union all
      select to_char(sh.updated_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD'), 'Shared expense taken off rent: ' || s.description, -sh.amount, false
        from split_shares sh join splits s on s.id = sh.split_id
       where s.payer_id = ${memberId} and sh.status = 'via_rent' and s.cancelled_at is null
    ) h order by date desc limit ${limit}`;
  return rows;
}

function memberRent(rent: number | null, defaultRent: number): number {
  return rent !== null && rent > 0 ? rent : defaultRent;
}

/** Adds the month's rent for every active resident who doesn't have it yet. Safe to run twice. */
export async function generateRent(cycle: string, actorId: string | null): Promise<{ cycle: string; added: number }> {
  if (!/^\d{4}-\d{2}$/.test(cycle)) throw new Error("Month must look like 2027-01.");
  const s = await getSettings();
  const sql = db();
  const members = await sql<{ id: string; rent: number | null }[]>`
    select id, rent from members m where active and is_resident
       and not exists (select 1 from rent_charges r where r.member_id = m.id and r.cycle = ${cycle})`;
  for (const m of members) {
    await sql`insert into rent_charges (member_id, cycle, amount, note)
              values (${m.id}, ${cycle}, ${memberRent(m.rent, s.default_rent)}, ${"Rent " + cycleName(cycle)})
              on conflict (member_id, cycle) do nothing`;
  }
  if (members.length) await audit(actorId, "generate_rent", "rent_charges", null, { cycle, added: members.length });
  return { cycle, added: members.length };
}

export function currentCycleFor(today = todayIST(), mode: "next" | "current" = "next") {
  return cycleFor(today, mode);
}

// ---------- Payments ----------

export async function reportPayment(memberId: string, p: { amount: number; paid_on: string; method: "upi" | "cash"; upi_account_id: string | null; utr: string | null; note: string; proof_path: string | null }) {
  if (!(p.amount > 0)) throw new Error("Amount must be more than 0.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(p.paid_on) || p.paid_on > todayIST()) throw new Error("Please pick the date you paid.");
  const utr = p.utr ? p.utr.replace(/\D/g, "") || null : null;
  if (utr && utr.length !== 12) throw new Error("The UPI reference (UTR) number has 12 digits.");
  const sql = db();
  if (utr) {
    const [dup] = await sql`select 1 from payments where utr = ${utr} and status <> 'rejected'`;
    if (dup) throw new Error("This UPI reference number has already been recorded.");
  }
  const [pay] = await sql<{ id: string }[]>`
    insert into payments (member_id, amount, paid_on, method, upi_account_id, utr, note, proof_path, status, source, reported_by)
    values (${memberId}, ${round2(p.amount)}, ${p.paid_on}, ${p.method}, ${p.method === "upi" ? p.upi_account_id : null}, ${utr}, ${p.note},
            ${p.proof_path}, 'pending', 'member', ${memberId})
    returning id`;
  const [m] = await sql<{ name: string }[]>`select name from members where id = ${memberId}`;
  await notifySoon(await admins(), {
    kind: "admin", title: `${m?.name ?? "A resident"} paid ${inr(p.amount)}`,
    body: p.method === "cash" ? "Cash. Tap to approve." : `UPI${p.proof_path ? ", screenshot attached" : ""}. Tap to approve.`,
    url: "/admin/payments",
  });
  return { id: pay.id, status: "pending" as const };
}

export async function recordPayment(actorId: string, memberId: string, p: { amount: number; paid_on: string; method: "upi" | "cash"; upi_account_id: string | null; utr: string | null; note: string }) {
  if (!(p.amount > 0)) throw new Error("Amount must be more than 0.");
  const utr = p.utr ? p.utr.replace(/\D/g, "") || null : null;
  const [pay] = await db()<{ id: string }[]>`
    insert into payments (member_id, amount, paid_on, method, upi_account_id, utr, note, status, source, reported_by, confirmed_by, confirmed_at)
    values (${memberId}, ${round2(p.amount)}, ${p.paid_on}, ${p.method}, ${p.upi_account_id}, ${utr}, ${p.note}, 'confirmed', 'admin', ${actorId}, ${actorId}, now())
    returning id`;
  await audit(actorId, "record_payment", "payments", pay.id, { memberId, amount: p.amount });
  await notifySoon([memberId], { kind: "payment", title: `Payment of ${inr(p.amount)} recorded`, body: "The accounts team recorded your payment. Thank you!", url: "/" });
  return pay.id;
}

export async function decidePayment(actorId: string, paymentId: string, decision: "confirmed" | "rejected", amount?: number, note = "") {
  const sql = db();
  const [p] = await sql<{ member_id: string; amount: number; status: string }[]>`select member_id, amount, status from payments where id = ${paymentId}`;
  if (!p) throw new Error("Payment not found.");
  if (p.status !== "pending") throw new Error(`This payment is already ${p.status}.`);
  const finalAmount = decision === "confirmed" && amount && amount > 0 ? round2(amount) : p.amount;
  await sql`update payments set status = ${decision}, amount = ${finalAmount}, confirmed_by = ${actorId}, confirmed_at = now(), admin_note = ${note} where id = ${paymentId}`;
  await audit(actorId, `payment_${decision}`, "payments", paymentId, { amount: finalAmount });
  await notifySoon([p.member_id], decision === "confirmed"
    ? { kind: "payment", title: `Payment of ${inr(finalAmount)} confirmed`, body: "Thank you!", url: "/" }
    : { kind: "payment", title: "Payment not found", body: note || `The accounts team couldn't find your payment of ${inr(p.amount)}. Please check with them.`, url: "/" });
}

export async function addAdjustment(actorId: string, memberId: string, amount: number, reason: string) {
  if (!amount) throw new Error("Amount can't be 0.");
  if (!reason.trim()) throw new Error("Please give a reason.");
  const [a] = await db()<{ id: string }[]>`
    insert into adjustments (member_id, amount, reason, created_by) values (${memberId}, ${round2(amount)}, ${reason.trim()}, ${actorId}) returning id`;
  await audit(actorId, "adjustment", "adjustments", a.id, { memberId, amount, reason });
}

// ---------- Promised pay dates ----------

export async function setCommitment(actorId: string, memberId: string, promiseDate: string, amount: number | null, note: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(promiseDate)) throw new Error("Please pick a date.");
  if (promiseDate < todayIST()) throw new Error("The date can't be in the past.");
  const sql = db();
  await sql.begin(async (tx) => {
    await tx`update commitments set status = 'replaced' where member_id = ${memberId} and status = 'active'`;
    await tx`insert into commitments (member_id, promise_date, amount, note, created_by)
             values (${memberId}, ${promiseDate}, ${amount}, ${note}, ${actorId})`;
  });
}

export async function cancelCommitment(memberId: string) {
  await db()`update commitments set status = 'cancelled' where member_id = ${memberId} and status = 'active'`;
}

export async function activeCommitment(memberId: string) {
  const [c] = await db()<{ id: string; promise_date: string; amount: number | null; note: string }[]>`
    select id, promise_date, amount, note from commitments where member_id = ${memberId} and status = 'active'`;
  return c ?? null;
}
