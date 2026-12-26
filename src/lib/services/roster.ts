import { db, ensureSchema } from "../db";
import { addDays, niceDay, niceTime, todayIST, weekStart, weekday } from "../dates";
import { assignWeek, isAway, type RosterPerson, type RosterSlot } from "../domain/roster";
import { audit, notifySoon } from "../notify";
import { getSettings, saveSettings, type Settings } from "../settings";
import { queueInvite, sendInvitesSoon } from "./calendar";

export type Tx = import("postgres").TransactionSql;
export type Service = { id: string; name: string; days: number[]; start_time: string | null; minutes: number; people: number; sunday_people: number | null; active: boolean; sort: number };
/** People needed on a date: some services need more on Sundays. */
const peopleOn = (v: Service, date: string) => (weekday(date) === 0 ? v.sunday_people ?? v.people : v.people);
export type Slot = {
  id: string; week_start: string; service_id: string; service: string; on_date: string; position: number; start_time: string | null;
  starts_at: Date; ends_at: Date; member_id: string | null; member: string | null; pinned: boolean; published: boolean;
  cover_id: string | null; cover_status: "open" | "pending" | null; cover_from: string | null; cover_from_name: string | null;
  cover_reason: string | null; cover_by: string | null; cover_by_name: string | null; cover_credits: number | null;
};
/** Someone whose turns changed, to be told once the change is saved. */
export type Told = { member: string; title: string; body: string };

export const slotWhen = (s: { on_date: string; start_time: string | null }) => `${niceDay(s.on_date)}${s.start_time ? `, ${niceTime(s.start_time)}` : ""}`;
const minutesOf = (t: string | null) => (t ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)) : null);

export async function serviceManagers(): Promise<string[]> {
  const rows = await db()<{ id: string }[]>`select id from members where active and (is_service_manager or is_admin)`;
  return rows.map((r) => r.id);
}

export async function listServices(all = false) {
  await ensureSchema();
  return db()<Service[]>`select id, name, days, start_time, minutes, people, sunday_people, active, sort from services where ${all} or active order by active desc, sort, start_time nulls last, name`;
}

// ---------- Reading turns ----------

export async function slotsWhere(f: { week?: string; member?: string; upcoming?: boolean; openOnly?: boolean; id?: string }) {
  await ensureSchema();
  const sql = db();
  return sql<Slot[]>`
    select s.id, s.week_start, s.service_id, v.name as service, s.on_date, s.position, s.start_time, s.starts_at, s.ends_at,
           s.member_id, m.name as member, s.pinned, w.status = 'published' as published,
           c.id as cover_id, c.status as cover_status, c.from_member as cover_from, cf.name as cover_from_name, c.reason as cover_reason,
           c.taken_by as cover_by, ct.name as cover_by_name, c.credits as cover_credits
      from service_slots s join services v on v.id = s.service_id join service_weeks w on w.week_start = s.week_start
      left join members m on m.id = s.member_id
      left join service_covers c on c.slot_id = s.id and c.status in ('open', 'pending')
      left join members cf on cf.id = c.from_member left join members ct on ct.id = c.taken_by
     where true ${f.week ? sql`and s.week_start = ${f.week}` : sql``} ${f.id ? sql`and s.id = ${f.id}` : sql``}
           ${f.member ? sql`and s.member_id = ${f.member}` : sql``}
           ${f.upcoming ? sql`and s.ends_at > now() and w.status = 'published'` : sql``}
           ${f.openOnly ? sql`and c.id is not null` : sql``}
     order by s.starts_at, v.sort, s.position`;
}

export async function weekStatus(week: string): Promise<"none" | "draft" | "published"> {
  await ensureSchema();
  const [w] = await db()<{ status: "draft" | "published" }[]>`select status from service_weeks where week_start = ${week}`;
  return w?.status ?? "none";
}

// ---------- People ----------

export type Helper = {
  id: string; name: string; max: number; service_max: number | null; cannot: string[]; prefs: string[];
  away: { from: string; to: string | null }[]; recent: Record<string, number>; credits: number;
};

/** Residents with their limits, what they can't do, preferences, leave, and what they did in the 4 weeks before `week`. */
export async function helpers(week = weekStart(todayIST()), tx: Tx | ReturnType<typeof db> = db()): Promise<Helper[]> {
  const s = await getSettings();
  const rows = await tx<(Omit<Helper, "max" | "recent"> & { recent: Record<string, number> | null })[]>`
    select m.id, m.name, m.service_max,
           coalesce((select array_agg(r.service_id::text) from service_rules r where r.member_id = m.id and not r.allowed), '{}') as cannot,
           coalesce((select array_agg(r.service_id::text order by r.pref) from service_rules r where r.member_id = m.id and r.allowed and r.pref is not null), '{}') as prefs,
           coalesce((select json_agg(json_build_object('from', l.from_date, 'to', l.to_date)) from service_leaves l where l.member_id = m.id), '[]') as away,
           (select json_object_agg(x.service_id, x.n) from (
              select s.service_id, count(*)::int as n from service_slots s join service_weeks w on w.week_start = s.week_start and w.status = 'published'
               where s.member_id = m.id and s.week_start < ${week} and s.week_start >= ${addDays(week, -28)} group by 1) x) as recent,
           coalesce((select sum(amount)::int from service_credits c where c.member_id = m.id), 0) as credits
      from members m where m.active and m.is_resident order by m.name`;
  return rows.map((r) => ({ ...r, max: r.service_max ?? s.service_weekly_max, recent: r.recent ?? {} }));
}

const asPerson = (h: Helper): RosterPerson => ({ id: h.id, max: h.max, fixedMax: h.service_max !== null, cannot: h.cannot, prefs: h.prefs, away: h.away, recent: h.recent });

export function whyNot(h: Helper, s: Pick<Slot, "service_id" | "on_date">): string | null {
  if (h.cannot.includes(s.service_id)) return "doesn't do this service";
  if (isAway(h, s.on_date)) return "away";
  return null;
}

// ---------- Planning a week ----------

/** Adds a row for every person needed that week. Turns that already started are left out. */
async function addMissingSlots(tx: Tx, week: string) {
  const services = await tx<Service[]>`select * from services where active`;
  const wanted = services.flatMap((v) => [0, 1, 2, 3, 4, 5, 6].map((i) => addDays(week, i)).filter((d) => v.days.includes(weekday(d)))
    .flatMap((d) => Array.from({ length: peopleOn(v, d) }, (_, i) => ({ service_id: v.id, on_date: d, position: i + 1 }))));
  if (wanted.length) {
    await tx`
      insert into service_slots (week_start, service_id, on_date, position, start_time, starts_at, ends_at)
      select ${week}, v.id, x.on_date, x.position, v.start_time, t.starts_at, t.ends_at
        from jsonb_to_recordset(${tx.json(wanted)}) as x(service_id uuid, on_date date, position int)
        join services v on v.id = x.service_id
        cross join lateral (select
          (x.on_date + coalesce(v.start_time, '07:30')) at time zone 'Asia/Kolkata' as starts_at,
          case when v.start_time is null then (x.on_date + time '23:59') at time zone 'Asia/Kolkata'
               else (x.on_date + v.start_time + make_interval(mins => v.minutes)) at time zone 'Asia/Kolkata' end as ends_at) t
       where t.starts_at > now()
      on conflict (service_id, on_date, position) do nothing`;
  }
  return new Set(wanted.map((w) => `${w.service_id}|${w.on_date}|${w.position}`));
}

async function solve(tx: Tx, week: string, s: Settings): Promise<{ filled: Map<string, string>; empty: number }> {
  const people = await helpers(week, tx);
  const rows = await tx<{ id: string; service_id: string; on_date: string; start_time: string | null; minutes: number; member_id: string | null; past: boolean; not_for: string[] }[]>`
    select s.id, s.service_id, s.on_date, s.start_time, v.minutes, s.member_id, s.starts_at <= now() as past,
           coalesce((select array_agg(c.from_member::text) from service_covers c where c.slot_id = s.id), '{}') as not_for
      from service_slots s join services v on v.id = s.service_id where s.week_start = ${week}`;
  const slots: RosterSlot[] = rows.filter((r) => r.member_id || !r.past).map((r) => {
    const start = minutesOf(r.start_time);
    return { id: r.id, service: r.service_id, date: r.on_date, start, end: start === null ? null : start + r.minutes, member: r.member_id, notFor: r.not_for };
  });
  const filled = assignWeek(people.map(asPerson), slots, { seed: week, allowExtra: s.service_shortage === "extra" });
  return { filled, empty: slots.filter((x) => !x.member).length - filled.size };
}

/**
 * Makes the plan for a week. A draft is worked out afresh, keeping the turns a manager chose by hand.
 * Once published, only empty turns are filled, so nobody's turn moves without a reason.
 */
export async function planWeek(actorId: string | null, week: string): Promise<{ filled: number; empty: number }> {
  await ensureSchema();
  if (weekStart(week) !== week) throw new Error("A week starts on a Monday.");
  if (week < weekStart(todayIST())) throw new Error("That week is over.");
  if (week > addDays(weekStart(todayIST()), 56)) throw new Error("That is too far ahead.");
  const s = await getSettings();
  const told: Told[] = [];
  const res = await db().begin(async (tx) => {
    await tx`insert into service_weeks (week_start) values (${week}) on conflict do nothing`;
    const [w] = await tx<{ status: string }[]>`select status from service_weeks where week_start = ${week} for update`;
    const wanted = await addMissingSlots(tx, week);
    if (w.status === "draft") {
      const now = await tx<{ id: string; k: string }[]>`select id, service_id || '|' || on_date || '|' || position as k from service_slots where week_start = ${week}`;
      const gone = now.filter((x) => !wanted.has(x.k)).map((x) => x.id);
      if (gone.length) await tx`delete from service_slots where id in ${tx(gone)}`;
      await tx`update service_slots set member_id = null where week_start = ${week} and not pinned`;
      // A pinned person may have left or gone on leave since.
      await tx`update service_slots s set member_id = null, pinned = false where week_start = ${week} and member_id is not null and (
                 not exists (select 1 from members m where m.id = s.member_id and m.active and m.is_resident)
                 or exists (select 1 from service_leaves l where l.member_id = s.member_id and l.from_date <= s.on_date and (l.to_date is null or l.to_date >= s.on_date)))`;
    }
    const { filled, empty } = await solve(tx, week, s);
    if (w.status === "draft") {
      if (filled.size) {
        const pairs = [...filled].map(([id, member]) => ({ id, member }));
        await tx`update service_slots s set member_id = x.member from jsonb_to_recordset(${tx.json(pairs)}) as x(id uuid, member uuid) where s.id = x.id`;
      }
    } else {
      for (const [id, member] of filled) told.push(...(await setSlotMember(tx, id, member, s)));
    }
    return { filled: filled.size, empty };
  });
  await tell(told);
  if (actorId) await audit(actorId, "plan_services", "service_weeks", null, { week, ...res });
  return res;
}

export async function publishWeek(actorId: string | null, week: string) {
  await ensureSchema();
  const s = await getSettings();
  const turns = await db().begin(async (tx) => {
    const res = await tx`update service_weeks set status = 'published', published_at = now() where week_start = ${week} and status = 'draft'`;
    if (!res.count) throw new Error("This plan is already published. Please refresh.");
    await tx`update service_slots set reminded_at = case when starts_at <= now() + ${s.service_remind_minutes + " minutes"}::interval then now() end where week_start = ${week}`;
    const rows = await tx<{ id: string; title: string; on_date: string; start_time: string | null; starts_at: Date; ends_at: Date; member_id: string }[]>`
      select s.id, v.name as title, s.on_date, s.start_time, s.starts_at, s.ends_at, s.member_id
        from service_slots s join services v on v.id = s.service_id
       where s.week_start = ${week} and s.member_id is not null and s.ends_at > now() order by s.starts_at`;
    if (rows.length) {
      await tx`insert into service_invites (slot_id, member_id, method, seq, title, on_date, timed, starts_at, ends_at)
               select s.id, s.member_id, 'REQUEST', 0, v.name, s.on_date, s.start_time is not null, s.starts_at, s.ends_at
                 from service_slots s join services v on v.id = s.service_id join members m on m.id = s.member_id
                where s.week_start = ${week} and s.ends_at > now() and m.service_calendar order by s.starts_at`;
    }
    return rows;
  });
  const mine = new Map<string, string[]>();
  for (const t of turns) mine.set(t.member_id, [...(mine.get(t.member_id) ?? []), `${slotWhen(t)}: ${t.title}`]);
  await Promise.all([...mine].map(([id, list]) => notifySoon([id], {
    kind: "service", title: `Your ${list.length === 1 ? "service" : `${list.length} services`} ${week > todayIST() ? `for the week of ${niceDay(week)}` : "this week"}`,
    body: list.join("\n"), url: "/services",
  })));
  await sendInvitesSoon();
  if (actorId) await audit(actorId, "publish_services", "service_weeks", null, { week, turns: turns.length });
}

// ---------- Changing one turn ----------

/**
 * The one place a published turn changes hands: calendar, reminder, credits and open cover requests all follow.
 * Returns what to tell people, to be sent after the transaction.
 */
export async function setSlotMember(tx: Tx, slotId: string, member: string | null, s: Settings, o: { cover?: boolean; quietOld?: boolean } = {}): Promise<Told[]> {
  const [x] = await tx<{ id: string; title: string; on_date: string; start_time: string | null; starts_at: Date; ends_at: Date; member_id: string | null; published: boolean }[]>`
    select s.id, v.name as title, s.on_date, s.start_time, s.starts_at, s.ends_at, s.member_id, w.status = 'published' as published
      from service_slots s join services v on v.id = s.service_id join service_weeks w on w.week_start = s.week_start
     where s.id = ${slotId} for update of s`;
  if (!x) throw new Error("This service is no longer in the plan. Please refresh.");
  if (member && !o.cover) await tx`update service_covers set status = 'closed' where slot_id = ${slotId} and status in ('open', 'pending')`;
  if (x.member_id === member) return [];
  await tx`update service_slots set member_id = ${member},
             reminded_at = case when starts_at <= now() + ${s.service_remind_minutes + " minutes"}::interval then now() end where id = ${slotId}`;
  const told: Told[] = [];
  if (x.member_id) {
    // Credits are for doing the service, so they go when the turn does.
    await tx`delete from service_credits where slot_id = ${slotId} and member_id = ${x.member_id}`;
    if (x.published) {
      await queueInvite(tx, x, x.member_id, "CANCEL");
      if (!o.quietOld) told.push({ member: x.member_id, title: "You don't have this service any more", body: `${x.title}, ${slotWhen(x)}.` });
    }
  }
  if (member && x.published) {
    await queueInvite(tx, x, member, "REQUEST");
    if (!o.cover) told.push({ member, title: `Service for you: ${x.title}`, body: `${slotWhen(x)}. Tap to see it.` });
  }
  return told;
}

export async function tell(told: Told[]) {
  await Promise.all(told.map((t) => notifySoon([t.member], { kind: "service", title: t.title, body: t.body, url: "/services" })));
  await sendInvitesSoon();
}

/** A manager picks someone (or nobody) for a turn. Their choice wins over limits, but not over a clash. */
export async function assignByHand(actorId: string, slotId: string, member: string | null) {
  await ensureSchema();
  const s = await getSettings();
  const told = await db().begin(async (tx) => {
    const [x] = await tx<{ past: boolean }[]>`select ends_at <= now() as past from service_slots where id = ${slotId}`;
    if (!x) throw new Error("This service is no longer in the plan. Please refresh.");
    if (x.past) throw new Error("This service is already over.");
    if (member) {
      await tx`select 1 from members where id = ${member} for update`;
      const [m] = await tx`select 1 from members where id = ${member} and active and is_resident`;
      if (!m) throw new Error("Please pick a resident.");
      const c = await clashFor(tx, slotId, member);
      if (c) throw new Error(`They already have ${c} at that time.`);
    }
    const t = await setSlotMember(tx, slotId, member, s);
    await tx`update service_slots set pinned = ${member !== null} where id = ${slotId}`;
    return t;
  });
  await tell(told);
  await audit(actorId, "assign_service", "service_slots", slotId, { member });
}

/** The name of another service this person has at the same time, if any. */
export async function clashFor(tx: Tx, slotId: string, member: string): Promise<string | null> {
  const [c] = await tx<{ name: string }[]>`
    select v.name from service_slots a join service_slots b on b.member_id = ${member} and b.id <> a.id and b.on_date = a.on_date
      join services v on v.id = b.service_id
     where a.id = ${slotId} and (a.service_id = b.service_id
        or (a.start_time is not null and b.start_time is not null and a.starts_at < b.ends_at and b.starts_at < a.ends_at)) limit 1`;
  return c?.name ?? null;
}

// ---------- The manager's lists ----------

export async function saveService(actorId: string, v: { id?: string; name: string; days: number[]; start_time: string | null; minutes: number; people: number; sunday_people: number | null; active: boolean }) {
  await ensureSchema();
  const name = v.name.trim();
  const days = [...new Set(v.days)].filter((d) => Number.isInteger(d) && d >= 0 && d <= 6).sort();
  if (!name) throw new Error("Please enter the service name.");
  if (!days.length) throw new Error("Please pick at least one day.");
  if (v.start_time && !/^([01]\d|2[0-3]):[0-5]\d(:\d\d)?$/.test(v.start_time)) throw new Error("Please enter a valid time.");
  if (!Number.isInteger(v.minutes) || v.minutes < 5 || v.minutes > 600) throw new Error("It should take between 5 minutes and 10 hours.");
  if ([v.people, v.sunday_people ?? 1].some((n) => !Number.isInteger(n) || n < 1 || n > 20)) throw new Error("People needed should be between 1 and 20.");
  const s = await getSettings();
  const time = v.start_time?.slice(0, 5) ?? null;
  const told: Told[] = [];
  await db().begin(async (tx) => {
    if (!v.id) {
      await tx`insert into services (name, days, start_time, minutes, people, sunday_people, sort)
               values (${name}, string_to_array(${days.join(",")}, ',')::int[], ${v.start_time}, ${v.minutes}, ${v.people}, ${v.sunday_people}, (select coalesce(max(sort), 0) + 1 from services))`;
      return;
    }
    const [old] = await tx<Service[]>`select * from services where id = ${v.id} for update`;
    if (!old) throw new Error("This service no longer exists.");
    await tx`update services set name = ${name}, days = string_to_array(${days.join(",")}, ',')::int[], start_time = ${v.start_time}, minutes = ${v.minutes}, people = ${v.people}, sunday_people = ${v.sunday_people}, active = ${v.active} where id = ${v.id}`;
    if (!v.active) {
      const upcoming = await tx<{ id: string }[]>`select id from service_slots where service_id = ${v.id} and starts_at > now()`;
      for (const u of upcoming) told.push(...(await setSlotMember(tx, u.id, null, s)));
      await tx`delete from service_slots where service_id = ${v.id} and starts_at > now()`;
      return;
    }
    if ((old.start_time?.slice(0, 5) ?? null) !== time || old.minutes !== v.minutes || old.name !== name) {
      // A new time applies straight away, also to turns people already have.
      const moved = await tx<{ id: string; on_date: string; start_time: string | null; starts_at: Date; ends_at: Date; member_id: string | null; published: boolean }[]>`
        update service_slots x set start_time = v.start_time,
               starts_at = (x.on_date + coalesce(v.start_time, '07:30')) at time zone 'Asia/Kolkata',
               ends_at = case when v.start_time is null then (x.on_date + time '23:59') at time zone 'Asia/Kolkata'
                              else (x.on_date + v.start_time + make_interval(mins => v.minutes)) at time zone 'Asia/Kolkata' end,
               reminded_at = case when (x.on_date + coalesce(v.start_time, '07:30')) at time zone 'Asia/Kolkata' <= now() + ${s.service_remind_minutes + " minutes"}::interval then coalesce(x.reminded_at, now()) end
          from services v, service_weeks w
         where v.id = x.service_id and w.week_start = x.week_start and x.service_id = ${v.id} and x.starts_at > now()
        returning x.id, x.on_date, x.start_time, x.starts_at, x.ends_at, x.member_id, w.status = 'published' as published`;
      for (const m of moved) {
        if (!m.member_id || !m.published) continue;
        await queueInvite(tx, { ...m, title: name }, m.member_id, "REQUEST");
        if ((old.start_time?.slice(0, 5) ?? null) !== time) told.push({ member: m.member_id, title: `New time for ${name}`, body: `${slotWhen(m)}${m.start_time ? "" : ", time to be decided"}.` });
      }
    }
  });
  await tell(told);
  await audit(actorId, "save_service", "services", v.id ?? null, { name, days, start_time: v.start_time, people: v.people, active: v.active });
}

/** The residents table: turns a week, and which services each person may do. */
export async function saveResidentTable(actorId: string, rows: { id: string; max: number | null; allowed: string[] }[], serviceIds: string[]) {
  await ensureSchema();
  for (const r of rows) if (r.max !== null && (!Number.isInteger(r.max) || r.max < 0 || r.max > 21)) throw new Error("Services a week should be between 0 and 21.");
  const rules = rows.flatMap((r) => serviceIds.map((v) => ({ m: r.id, v, ok: r.allowed.includes(v) })));
  await db().begin(async (tx) => {
    await tx`update members m set service_max = x.max from jsonb_to_recordset(${tx.json(rows)}) as x(id uuid, max int) where m.id = x.id`;
    // Only what differs from "may do it" is stored. A preference for something they may no longer do goes.
    await tx`delete from service_rules r using jsonb_to_recordset(${tx.json(rules)}) as x(m uuid, v uuid, ok boolean)
              where r.member_id = x.m and r.service_id = x.v and ((not x.ok) or (r.pref is null))`;
    await tx`insert into service_rules (member_id, service_id, allowed) select x.m, x.v, false
               from jsonb_to_recordset(${tx.json(rules)}) as x(m uuid, v uuid, ok boolean) join members on members.id = x.m join services on services.id = x.v
              where not x.ok on conflict (member_id, service_id) do update set allowed = false, pref = null`;
  });
  await audit(actorId, "save_service_residents", "members", null, { people: rows.length });
}

export async function savePreferences(memberId: string, prefs: string[], calendar: boolean) {
  await ensureSchema();
  const picked = prefs.filter(Boolean);
  if (new Set(picked).size !== picked.length) throw new Error("Please pick three different services.");
  await db().begin(async (tx) => {
    await tx`delete from service_rules where member_id = ${memberId} and allowed`;
    for (const [i, v] of picked.slice(0, 3).entries()) {
      const r = await tx`insert into service_rules (member_id, service_id, pref) select ${memberId}, id, ${i + 1} from services where id = ${v} and active
                         on conflict (member_id, service_id) do nothing`;
      if (!r.count) throw new Error("You can't pick one of those services. Please refresh.");
    }
    const [m] = await tx<{ was: boolean }[]>`select service_calendar as was from members where id = ${memberId} for update`;
    if (m.was === calendar) return;
    await tx`update members set service_calendar = ${calendar} where id = ${memberId}`;
    const mine = await tx<{ id: string; title: string; on_date: string; start_time: string | null; starts_at: Date; ends_at: Date }[]>`
      select s.id, v.name as title, s.on_date, s.start_time, s.starts_at, s.ends_at from service_slots s join services v on v.id = s.service_id
        join service_weeks w on w.week_start = s.week_start and w.status = 'published' where s.member_id = ${memberId} and s.starts_at > now()`;
    for (const x of mine) await queueInvite(tx, x, memberId, calendar ? "REQUEST" : "CANCEL");
  });
  await sendInvitesSoon();
}

export async function saveServiceSettings(actorId: string, values: Partial<Settings>) {
  await saveSettings(values);
  await audit(actorId, "save_service_settings", "settings", null, values);
}
