import { currentUser, managesServices } from "@/lib/auth";
import { db } from "@/lib/db";
import { addDays, niceDay, niceTime, todayIST } from "@/lib/dates";
import { slotsWhere } from "@/lib/services/roster";

function csv(rows: Record<string, unknown>[]): string {
  if (!rows.length) return "";
  const cols = Object.keys(rows[0]);
  const esc = (v: unknown) => { const s = v === null || v === undefined ? "" : v instanceof Date ? v.toISOString() : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return [cols.join(","), ...rows.map((r) => cols.map((c) => esc(r[c])).join(","))].join("\n");
}

/** CSV downloads for the accounts team (open in Excel or Google Sheets). */
export async function GET(req: Request, ctx: RouteContext<"/api/export/[kind]">) {
  const user = await currentUser();
  const { kind } = await ctx.params;
  if (!user || !(user.is_admin || (kind === "services" && managesServices(user)))) return new Response("Forbidden", { status: 403 });
  const sql = db();
  let rows: Record<string, unknown>[];
  if (kind === "payments") rows = await sql`select p.paid_on, m.name, p.amount, p.method, u.label as upi_account, p.utr, p.status, p.note, p.admin_note from payments p join members m on m.id = p.member_id left join upi_accounts u on u.id = p.upi_account_id order by p.paid_on desc`;
  else if (kind === "claims") rows = await sql`select r.spent_on, m.name, r.category, c.name as category_name, r.event, r.description, r.amount, r.status, r.settlement, r.paid_out_at, r.admin_note from reimbursements r join members m on m.id = r.member_id join categories c on c.code = r.category order by r.spent_on desc`;
  else if (kind === "balances") rows = await sql`select m.name, m.email, m.rent, b.charges, b.adjustments, b.payments, b.pending, b.reimb_credit, b.split_debit, b.split_credit, b.balance from members m join member_balances b on b.member_id = m.id where m.is_resident order by m.name`;
  else if (kind === "splits") rows = await sql`select s.spent_on, s.description, p.name as paid_by, s.total, m.name as person, sh.amount, sh.status from splits s join members p on p.id = s.payer_id join split_shares sh on sh.split_id = s.id join members m on m.id = sh.member_id where s.cancelled_at is null order by s.spent_on desc`;
  else if (kind === "services") {
    const week = new URL(req.url).searchParams.get("week") ?? "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(week)) return new Response("Not found", { status: 404 });
    // One row per service, one column per day, like the sheet on the wall.
    const slots = await slotsWhere({ week });
    const days = Array.from({ length: 7 }, (_, i) => addDays(week, i));
    rows = [...new Set(slots.map((s) => s.service_id))].map((id) => {
      const mine = slots.filter((s) => s.service_id === id);
      return { Service: mine[0].service, Time: niceTime(mine[0].start_time), ...Object.fromEntries(days.map((d) => [niceDay(d), mine.filter((s) => s.on_date === d).map((s) => s.member ?? "(empty)").join(", ")])) };
    });
  }
  else return new Response("Not found", { status: 404 });
  return new Response("﻿" + csv(rows), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="yoga-${kind}-${todayIST()}.csv"` },
  });
}
