import { createHash } from "node:crypto";
import { db, ensureSchema } from "../db";
import { addDays, niceDay, niceTime, todayIST, weekStart, weekday } from "../dates";
import { appUrl, sessionSecret } from "../env";
import { notify } from "../notify";
import { getSettings } from "../settings";
import { sendInvites } from "./calendar";
import { planWeek, publishWeek, serviceManagers, weekStatus } from "./roster";

/** Lets the database's own scheduler (and nobody else) call /api/cron/tick. */
export function tickToken(): string {
  return createHash("sha256").update(`yoga-tick:${sessionSecret()}`).digest("hex");
}

/**
 * Sends the reminders that are due, tells managers about a turn nobody has taken, and sends leftover
 * calendar invites. Each turn is claimed before sending, so calling this twice never reminds twice.
 */
export async function runTick(): Promise<{ reminded: number; empty: number; invites: number }> {
  await ensureSchema();
  const s = await getSettings();
  const due = await db()<{ member_id: string | null; service: string; start_time: string | null; has_push: boolean }[]>`
    update service_slots x set reminded_at = now() from services v, service_weeks w
     where v.id = x.service_id and w.week_start = x.week_start and w.status = 'published' and x.reminded_at is null
       and x.starts_at > now() and x.starts_at <= now() + ${s.service_remind_minutes + " minutes"}::interval
    returning x.member_id, v.name as service, x.start_time, exists (select 1 from push_subscriptions p where p.member_id = x.member_id) as has_push`;
  const empty = due.filter((d) => !d.member_id);
  await Promise.all(due.filter((d) => d.member_id).map((d) => notify([d.member_id!], {
    kind: "service", title: d.start_time ? `${d.service} at ${niceTime(d.start_time)}` : `Today: ${d.service}`,
    body: d.start_time ? `Your service starts in about ${s.service_remind_minutes} minutes.` : "Your service today.", url: "/services",
    email: !d.has_push, // the phone notification is enough when they have it
  })));
  if (empty.length) {
    await notify(await serviceManagers(), {
      kind: "service", title: empty.length === 1 ? `Nobody for ${empty[0].service}` : `Nobody for ${empty.length} services`,
      body: empty.map((d) => `${d.service}${d.start_time ? ` at ${niceTime(d.start_time)}` : " today"}`).join("\n"), url: "/services/manage",
    });
  }
  return { reminded: due.length - empty.length, empty: empty.length, invites: await sendInvites() };
}

/** Part of the daily job: on the chosen day, drafts next week's plan (and publishes it, if the managers want that). */
export async function draftNextWeek(today = todayIST()): Promise<string | null> {
  const s = await getSettings();
  if (weekday(today) !== s.service_plan_day) return null;
  const week = addDays(weekStart(today), 7);
  if ((await weekStatus(week)) !== "none") return null;
  const r = await planWeek(null, week);
  if (r.filled + r.empty === 0) return null;
  if (s.service_auto_publish) await publishWeek(null, week);
  await notify(await serviceManagers(), {
    kind: "service", title: s.service_auto_publish ? "Next week's services are published" : "Next week's services are ready to check",
    body: `From ${niceDay(week)}: ${r.filled} filled${r.empty ? `, ${r.empty} still empty` : ""}.${s.service_auto_publish ? "" : " Publish the plan so everyone sees it."}`,
    url: `/services/manage?week=${week}`,
  });
  return week;
}

let ticker: Promise<string | null> | null = null;

/**
 * Vercel's free plan only runs jobs once a day, so the 30-minute reminders are started by the database's own
 * free scheduler (Supabase Cron). Every 5 minutes it looks for something due, and calls the app only then.
 * Set up once per server start, on the live app only. Returns what's wrong, or null when it runs.
 */
export function ensureTicker(): Promise<string | null> {
  ticker ??= (async () => {
    if (process.env.VERCEL_ENV !== "production") return "Only runs on the live app.";
    try {
      const sql = db();
      await ensureSchema();
      await sql`create extension if not exists pg_cron with schema pg_catalog`;
      await sql`create extension if not exists pg_net`;
      await sql`select cron.schedule('yoga-service-tick', '*/5 * * * *', ${tickCommand(`${appUrl()}/api/cron/tick`, tickToken())})`;
      return null;
    } catch (e) {
      console.error("could not set up service reminders", e);
      ticker = null;
      return e instanceof Error ? e.message : String(e);
    }
  })();
  return ticker;
}

/** What the scheduler runs: one light query, and a call to the app only when there is work. */
export function tickCommand(url: string, token: string): string {
  const q = (v: string) => `'${v.replace(/'/g, "''")}'`;
  return `select net.http_get(url := ${q(url)}, headers := jsonb_build_object('Authorization', ${q(`Bearer ${token}`)}), timeout_milliseconds := 30000)
 where exists (
   select 1 from public.service_slots s join public.service_weeks w on w.week_start = s.week_start and w.status = 'published'
    where s.reminded_at is null and s.starts_at > now() and s.starts_at <= now() + make_interval(mins =>
      coalesce((select (value #>> '{}')::int from public.settings where key = 'service_remind_minutes'), 30)))
 or exists (
   select 1 from public.service_invites
    where sent_at is null and attempts < 3 and ends_at > now() and created_at < now() - interval '3 minutes' and (claimed_at is null or claimed_at < now() - interval '5 minutes'))`;
}

/** The scheduler logs every run; a week of that is plenty. */
export async function trimTickerLog() {
  if (process.env.VERCEL_ENV !== "production") return;
  await db()`delete from cron.job_run_details where end_time < now() - interval '7 days'`.catch((e) => console.error(e));
}
