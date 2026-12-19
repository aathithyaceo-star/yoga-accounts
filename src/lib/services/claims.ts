import { db } from "../db";
import { getSettings } from "../settings";
import { admins, audit, notifySoon } from "../notify";
import { inr, round2 } from "../money";

export type ClaimInput = { category: string; event: string; description: string; amount: number; spent_on: string; bill_path: string | null };

/** A resident claims money back. Small claims can be approved automatically (setting). */
export async function submitClaim(memberId: string, c: ClaimInput) {
  if (!(c.amount > 0)) throw new Error("Amount must be more than 0.");
  if (!c.description.trim()) throw new Error("Please describe what you bought.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(c.spent_on)) throw new Error("Please pick the date of purchase.");
  const sql = db();
  const [cat] = await sql`select 1 from categories where code = ${c.category} and active`;
  if (!cat) throw new Error("Please pick a category.");
  const s = await getSettings();
  const auto = s.reimbursement_auto_approve_below > 0 && c.amount < s.reimbursement_auto_approve_below;
  const [row] = await sql<{ id: string }[]>`
    insert into reimbursements (member_id, category, event, description, amount, spent_on, bill_path, status, settlement, decided_at, admin_note)
    values (${memberId}, ${c.category}, ${c.event.trim()}, ${c.description.trim()}, ${round2(c.amount)}, ${c.spent_on}, ${c.bill_path},
            ${auto ? "approved" : "pending"}, ${auto ? s.reimbursement_default_settlement : null}, ${auto ? sql`now()` : null},
            ${auto ? "Approved automatically" : ""})
    returning id`;
  if (auto) {
    await notifySoon([memberId], { kind: "claim", title: `Claim of ${inr(c.amount)} approved`, body: s.reimbursement_default_settlement === "rent" ? "It has been taken off your rent." : "It will be paid out to you.", url: "/claims" });
  } else {
    await notifySoon(await admins(), { kind: "admin", title: "New reimbursement claim", body: `${inr(c.amount)} for ${c.description.trim()}`, url: "/admin/claims" });
  }
  return row.id;
}

export async function withdrawClaim(memberId: string, id: string) {
  const res = await db()`update reimbursements set status = 'withdrawn', decided_at = now()
                         where id = ${id} and member_id = ${memberId} and status = 'pending'`;
  if (res.count === 0) throw new Error("Only pending claims can be withdrawn.");
}

/** Approve (settled through rent or paid out), or reject. */
export async function decideClaim(actorId: string, id: string, decision: "rent" | "payout" | "reject", note: string) {
  const sql = db();
  const [r] = await sql<{ member_id: string; amount: number; status: string; is_resident: boolean }[]>`
    select r.member_id, r.amount, r.status, m.is_resident from reimbursements r join members m on m.id = r.member_id where r.id = ${id}`;
  if (!r) throw new Error("Claim not found.");
  if (r.status !== "pending") throw new Error(`This claim is already ${r.status}.`);
  if (decision === "rent" && !r.is_resident) throw new Error("This person doesn't pay rent. Choose pay out instead.");
  if (decision === "reject") {
    await sql`update reimbursements set status = 'rejected', admin_note = ${note}, decided_by = ${actorId}, decided_at = now() where id = ${id}`;
    await notifySoon([r.member_id], { kind: "claim", title: "Claim not approved", body: note || `Your claim of ${inr(r.amount)} was not approved.`, url: "/claims" });
  } else {
    await sql`update reimbursements set status = 'approved', settlement = ${decision}, admin_note = ${note}, decided_by = ${actorId}, decided_at = now() where id = ${id}`;
    await notifySoon([r.member_id], { kind: "claim", title: `Claim of ${inr(r.amount)} approved`,
      body: decision === "rent" ? "It has been taken off your rent." : "It will be paid out to you.", url: "/claims" });
  }
  await audit(actorId, `claim_${decision}`, "reimbursements", id, { note });
}

export async function markPaidOut(actorId: string, id: string) {
  const res = await db()`update reimbursements set paid_out_at = now()
                         where id = ${id} and status = 'approved' and settlement = 'payout' and paid_out_at is null`;
  if (res.count === 0) throw new Error("Nothing to mark as paid.");
  await audit(actorId, "claim_paid_out", "reimbursements", id);
}
