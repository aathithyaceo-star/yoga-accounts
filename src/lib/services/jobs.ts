import { db, ensureSchema } from "../db";
import { cycleFor, cycleName, daysBetween, dayOfMonth, niceDate, ordinal, todayIST } from "../dates";
import { reminderKind } from "../domain/reminders";
import { fillTemplate, getSettings } from "../settings";
import { admins, notify } from "../notify";
import { inr } from "../money";
import { generateRent } from "./ledger";
import { draftNextWeek, ensureTicker, trimTickerLog } from "./service-jobs";

export type DailyResult = {
  date: string; skipped?: boolean; rent?: { cycle: string; added: number };
  reminders: { member: string; kind: string; channels: string[] }[];
  promisesClosed: number; splitNudges: number; adminDigest: boolean;
};

/**
 * Runs once a day (Vercel cron). Safe to run twice on the same day: the second run does nothing
 * unless force is set, and reminders are never sent twice on one day.
 */
export async function runDaily(today = todayIST(), force = false): Promise<DailyResult> {
  const sql = db();
  await ensureSchema();
  const result: DailyResult = { date: today, reminders: [], promisesClosed: 0, splitNudges: 0, adminDigest: false };
  if (!force) {
    const [done] = await sql`select 1 from job_runs where job = 'daily' and run_on = ${today}`;
    if (done) return { ...result, skipped: true };
  }
  const s = await getSettings();

  // 1. Rent day: add the month's rent for everyone.
  if (dayOfMonth(today) === s.rent_day) result.rent = await generateRent(cycleFor(today, s.rent_cycle), null);

  const people = await sql<{ id: string; name: string; balance: number; promise_id: string | null; promise_date: string | null; last_reminder: string | null }[]>`
    select m.id, m.name, coalesce(b.balance, 0) as balance, c.id as promise_id, c.promise_date,
           (select max(sent_on) from reminder_log r where r.member_id = m.id and r.kind in ('rent', 'followup', 'promise')) as last_reminder
      from members m
      left join member_balances b on b.member_id = m.id
      left join commitments c on c.member_id = m.id and c.status = 'active'
     where m.active and m.is_resident`;
  const cycle = (await sql<{ c: string | null }[]>`select max(cycle) as c from rent_charges`)[0]?.c ?? null;

  for (const p of people) {
    // 2. Close promises that are paid, or whose date has passed (normal follow-ups resume).
    let promiseDate = p.promise_date;
    if (p.promise_id && (p.balance <= 0 || (promiseDate && promiseDate < today))) {
      await sql`update commitments set status = 'done' where id = ${p.promise_id}`;
      result.promisesClosed++;
      promiseDate = null;
    }
    // 3. Rent reminders.
    const kind = reminderKind({ today, balance: p.balance, rentDay: s.rent_day, followupEvery: s.followup_every_days, lastReminder: p.last_reminder, promiseDate });
    if (!kind) continue;
    const vars = { name: p.name.split(" ")[0], community: s.community_name, cycle: cycleName(cycle), balance: p.balance.toLocaleString("en-IN"), due_day: ordinal(s.due_day) };
    const body = fillTemplate(kind === "promise" ? s.promise_message : s.rent_message, vars);
    const title = kind === "rent" ? `${s.community_name} rent for ${cycleName(cycle)}` : kind === "promise" ? "Rent due today, as promised" : `Reminder: ${inr(p.balance)} rent pending`;
    const sent = await notify([p.id], { kind: "rent", title, body: body + " Tap to pay.", url: "/pay", email: s.email_reminders });
    const channels = sent[p.id] ?? [];
    await sql`insert into reminder_log (member_id, kind, sent_on, channels, detail) values (${p.id}, ${kind}, ${today}, ${channels}, ${inr(p.balance)})`;
    result.reminders.push({ member: p.name, kind, channels });
  }

  // 4. Gentle nudges for unpaid shared expenses, every few days.
  const owing = await sql<{ member_id: string; total: number; oldest: string; last: string | null }[]>`
    select sh.member_id, sum(sh.amount) as total, min(s.spent_on) as oldest,
           (select max(sent_on) from reminder_log r where r.member_id = sh.member_id and r.kind = 'split') as last
      from split_shares sh join splits s on s.id = sh.split_id join members m on m.id = sh.member_id
     where s.cancelled_at is null and sh.status = 'open' and m.active
     group by sh.member_id`;
  for (const o of owing) {
    const anchor = o.last ?? o.oldest;
    if (daysBetween(anchor, today) < s.split_reminder_every_days) continue;
    await notify([o.member_id], { kind: "split", title: `You have ${inr(o.total)} to settle`, body: "From shared expenses. Pay them directly, then tap Mark paid.", url: "/splits" });
    await sql`insert into reminder_log (member_id, kind, sent_on, channels, detail) values (${o.member_id}, 'split', ${today}, ${["app"]}, ${inr(o.total)})`;
    result.splitNudges++;
  }

  // 5. One short note to the accounts team, only when something is waiting for them.
  const [w] = await sql<{ payments: number; claims: number; rents: number; signups: number }[]>`
    select (select count(*)::int from payments where status = 'pending') as payments,
           (select count(*)::int from reimbursements where status = 'pending') as claims,
           (select count(*)::int from rent_requests where status = 'pending') as rents,
           (select count(*)::int from signup_requests where status = 'pending') as signups`;
  const parts = [w.payments && `${w.payments} payment${w.payments > 1 ? "s" : ""} to confirm`, w.claims && `${w.claims} claim${w.claims > 1 ? "s" : ""} to review`, w.rents && `${w.rents} lower rent request${w.rents > 1 ? "s" : ""}`, w.signups && `${w.signups} sign-up${w.signups > 1 ? "s" : ""} to approve`].filter(Boolean);
  if (parts.length) {
    await notify(await admins(), { kind: "admin", title: "Waiting for the accounts team", body: parts.join(", ") + ".", url: "/admin" });
    result.adminDigest = true;
  }

  // 6. Next week's services. A problem here must not stop the rent reminders from being logged.
  try {
    await draftNextWeek(today);
    await ensureTicker();
    await trimTickerLog();
  } catch (e) {
    console.error("services job failed", e);
  }

  await sql`insert into job_runs (job, run_on, result) values ('daily', ${today}, ${sql.json(JSON.parse(JSON.stringify(result)))})`;
  return result;
}

export function describeRun(r: DailyResult): string {
  if (r.skipped) return `Already ran on ${niceDate(r.date)}.`;
  return [r.rent ? `Rent for ${cycleName(r.rent.cycle)} added for ${r.rent.added} people.` : "", `${r.reminders.length} reminders sent.`, r.splitNudges ? `${r.splitNudges} split nudges.` : ""].filter(Boolean).join(" ");
}
