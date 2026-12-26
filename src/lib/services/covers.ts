import { db, ensureSchema } from "../db";
import { niceDay, todayIST } from "../dates";
import { audit, notifySoon } from "../notify";
import { getSettings, type Settings } from "../settings";
import { clashFor, helpers, serviceManagers, setSlotMember, slotWhen, slotsWhere, tell, whyNot, type Told, type Tx } from "./roster";

// ---------- "I can't do it" and leave ----------

/** Takes a turn away from its owner and opens it to the others. */
async function release(tx: Tx, slotId: string, memberId: string, reason: string, s: Settings) {
  const told = await setSlotMember(tx, slotId, null, s, { quietOld: true });
  await tx`update service_slots set pinned = false where id = ${slotId}`;
  await tx`update service_covers set status = 'closed' where slot_id = ${slotId} and status in ('open', 'pending')`;
  await tx`insert into service_covers (slot_id, from_member, reason, credits) values (${slotId}, ${memberId}, ${reason}, ${s.service_cover_credits})`;
  return told;
}

/** Tells everyone who could take these turns, and the managers. One message per person. */
async function announce(slotIds: string[], from: string, reason: string) {
  if (!slotIds.length) return;
  const [people, all, managers, s] = await Promise.all([helpers(), slotsWhere({ openOnly: true, upcoming: true }), serviceManagers(), getSettings()]);
  const open = all.filter((x) => slotIds.includes(x.id));
  if (!open.length) return;
  const [who] = await db()<{ name: string }[]>`select name from members where id = ${from}`;
  const busy = await db()<{ member_id: string; slot: string }[]>`
    select b.member_id, a.id as slot from service_slots a join service_slots b on b.on_date = a.on_date and b.member_id is not null and b.id <> a.id
     where a.id in ${db()(open.map((o) => o.id))} and (a.service_id = b.service_id
        or (a.start_time is not null and b.start_time is not null and a.starts_at < b.ends_at and b.starts_at < a.ends_at))`;
  const credits = s.service_cover_credits;
  const groups = new Map<string, string[]>(); // same list of turns: one message to all of them
  for (const p of people) {
    if (p.id === from) continue;
    const can = open.filter((x) => !whyNot(p, x) && !busy.some((b) => b.member_id === p.id && b.slot === x.id));
    if (can.length) { const k = can.map((x) => x.id).join(); groups.set(k, [...(groups.get(k) ?? []), p.id]); }
  }
  const lines = (list: typeof open) => list.map((x) => `${x.service}, ${slotWhen(x)}`).join("\n");
  await Promise.all([...groups].map(([k, ids]) => {
    const list = open.filter((x) => k.split(",").includes(x.id));
    return notifySoon(ids, {
      kind: "service", title: list.length === 1 ? `Can you cover ${list[0].service}?` : `${list.length} services need someone`,
      body: `${lines(list)}\n${who?.name ?? "Someone"} can't make it.${credits ? ` You get ${credits} credit${credits === 1 ? "" : "s"}${list.length > 1 ? " for each" : ""}.` : ""}`,
      url: "/services", email: true,
    });
  }));
  const reached = new Set([...groups.values()].flat());
  await notifySoon(managers.filter((m) => m !== from && !reached.has(m)), {
    kind: "service", title: `${who?.name ?? "Someone"} can't do ${open.length === 1 ? open[0].service : `${open.length} services`}`,
    body: `${lines(open)}${reason ? `\n“${reason}”` : ""}\nOffered to ${reached.size} ${reached.size === 1 ? "person" : "people"}.`, url: "/services/manage",
  });
}

export async function cantDoIt(memberId: string, slotId: string, reason: string) {
  await ensureSchema();
  const s = await getSettings();
  const told = await db().begin(async (tx) => {
    const [x] = await tx<{ over: boolean }[]>`
      select s.ends_at <= now() as over from service_slots s join service_weeks w on w.week_start = s.week_start and w.status = 'published'
       where s.id = ${slotId} and s.member_id = ${memberId} for update of s`;
    if (!x) throw new Error("This service isn't yours any more. Please refresh.");
    if (x.over) throw new Error("This service is already over.");
    return release(tx, slotId, memberId, reason.trim().slice(0, 300), s);
  });
  await tell(told);
  await announce([slotId], memberId, reason.trim());
}

/** Away for some days, or until further notice. Turns they already have in that time are offered to the others. */
export async function addLeave(memberId: string, from: string, to: string | null, note: string): Promise<number> {
  await ensureSchema();
  const day = /^\d{4}-\d{2}-\d{2}$/;
  if (!day.test(from) || (to && !day.test(to))) throw new Error("Please pick the dates.");
  if (to && to < from) throw new Error("The last day is before the first day.");
  if (from < todayIST()) throw new Error("Please start from today or later.");
  const s = await getSettings();
  const told: Told[] = [];
  const ids = await db().begin(async (tx) => {
    await tx`insert into service_leaves (member_id, from_date, to_date, note) values (${memberId}, ${from}, ${to}, ${note.trim().slice(0, 300)})`;
    return dropTurns(tx, memberId, from, to, "Away", s, told);
  });
  await tell(told);
  await announce(ids, memberId, note.trim() || "Away");
  return ids.length;
}

async function dropTurns(tx: Tx, memberId: string, from: string, to: string | null, reason: string, s: Settings, told: Told[]) {
  // Plans that aren't published yet just leave a gap, which planning again fills.
  await tx`update service_slots s set member_id = null, pinned = false from service_weeks w
            where w.week_start = s.week_start and w.status = 'draft' and s.member_id = ${memberId} and s.on_date >= ${from} and (${to}::date is null or s.on_date <= ${to}::date)`;
  const rows = await tx<{ id: string }[]>`
    select id from service_slots where member_id = ${memberId} and (starts_at > now() or (start_time is null and ends_at > now())) and on_date >= ${from} and (${to}::date is null or on_date <= ${to}::date)`;
  for (const r of rows) told.push(...(await release(tx, r.id, memberId, reason, s)));
  return rows.map((r) => r.id);
}

/** Back early, or the plan changed. Leave that already began ends yesterday, so the days away stay on record. */
export async function endLeave(memberId: string, id: string, asManager = false) {
  await ensureSchema();
  const today = todayIST();
  const sql = db();
  await sql`delete from service_leaves where id = ${id} and from_date >= ${today} and (member_id = ${memberId} or ${asManager})`;
  await sql`update service_leaves set to_date = ${today}::date - 1 where id = ${id} and from_date < ${today} and (to_date is null or to_date >= ${today}) and (member_id = ${memberId} or ${asManager})`;
}

/** Someone moved out: their coming turns open up. Called when a member is made inactive or no longer a resident. */
export async function memberLeft(memberId: string) {
  await ensureSchema();
  const s = await getSettings();
  const told: Told[] = [];
  const ids = await db().begin(async (tx) => {
    await tx`update service_covers set status = 'open', taken_by = null where taken_by = ${memberId} and status = 'pending'`;
    return dropTurns(tx, memberId, todayIST(), null, "Moved out", s, told);
  });
  await tell(told);
  await announce(ids, memberId, "Moved out");
}

export type Leave = { id: string; member_id: string; name: string; from_date: string; to_date: string | null; note: string };

export async function currentLeaves(memberId?: string) {
  await ensureSchema();
  const sql = db();
  return sql<Leave[]>`
    select l.id, l.member_id, m.name, l.from_date, l.to_date, l.note from service_leaves l join members m on m.id = l.member_id
     where (l.to_date is null or l.to_date >= ${todayIST()}) and m.active ${memberId ? sql`and l.member_id = ${memberId}` : sql``} order by l.from_date, m.name`;
}

export const leaveText = (l: Pick<Leave, "from_date" | "to_date">) =>
  l.to_date === l.from_date ? niceDay(l.from_date) : l.to_date ? `${niceDay(l.from_date)} to ${niceDay(l.to_date)}` : `From ${niceDay(l.from_date)}, until they're back`;

// ---------- Covering ----------

/** First to accept gets it, unless the managers want to approve each one. Returns true when it is theirs now. */
export async function takeCover(memberId: string, coverId: string): Promise<boolean> {
  await ensureSchema();
  const s = await getSettings();
  const people = await helpers();
  const me = people.find((p) => p.id === memberId);
  if (!me) throw new Error("Only residents can take a service.");
  const r = await db().begin(async (tx) => {
    await tx`select 1 from members where id = ${memberId} for update`; // two taps on two clashing turns
    const [c] = await tx<{ slot_id: string; from_member: string; service_id: string; service: string; on_date: string; start_time: string | null; status: string; over: boolean }[]>`
      select c.slot_id, c.from_member, s.service_id, v.name as service, s.on_date, s.start_time, c.status, s.ends_at <= now() as over
        from service_covers c join service_slots s on s.id = c.slot_id join services v on v.id = s.service_id
       where c.id = ${coverId} for update of c`;
    if (!c || c.status !== "open") throw new Error("Someone else just took it. Thank you for offering!");
    if (c.over) throw new Error("This service is already over.");
    const no = whyNot(me, c);
    if (no === "away") throw new Error("You're marked as away that day. End your leave first.");
    if (no) throw new Error("You can't take this service. Please ask the service manager.");
    const clash = await clashFor(tx, c.slot_id, memberId);
    if (clash) throw new Error(`You already have ${clash} at that time.`);
    const own = c.from_member === memberId; // changed their mind: no approval, and no credits
    if (s.service_cover_approval && !own) {
      await tx`update service_covers set status = 'pending', taken_by = ${memberId} where id = ${coverId}`;
      return { ...c, own, done: false };
    }
    await giveCover(tx, coverId, c.slot_id, memberId, s);
    return { ...c, own, done: true };
  });
  await tell([]);
  if (!r.own) {
    await notifySoon(r.done ? [r.from_member] : (await serviceManagers()).filter((m) => m !== memberId), r.done
      ? { kind: "service", title: `${me.name} is covering for you`, body: `${r.service}, ${slotWhen(r)}.`, url: "/services" }
      : { kind: "service", title: `${me.name} offers to cover ${r.service}`, body: `${slotWhen(r)}. Tap to approve.`, url: "/services/manage" });
  }
  return r.done;
}

async function giveCover(tx: Tx, coverId: string, slotId: string, memberId: string, s: Settings) {
  await setSlotMember(tx, slotId, memberId, s, { cover: true });
  const [c] = await tx<{ credits: number; from_member: string; service: string; on_date: string }[]>`
    update service_covers c set status = 'taken', taken_by = ${memberId}, taken_at = now() from service_slots s join services v on v.id = s.service_id
     where c.id = ${coverId} and s.id = c.slot_id returning c.credits, c.from_member, v.name as service, s.on_date`;
  if (c.credits > 0 && c.from_member !== memberId) {
    await tx`insert into service_credits (member_id, amount, reason, slot_id) values (${memberId}, ${c.credits}, ${`Covered ${c.service}, ${niceDay(c.on_date)}`}, ${slotId})`;
  }
}

export async function decideCover(actorId: string, coverId: string, approve: boolean) {
  await ensureSchema();
  const s = await getSettings();
  const r = await db().begin(async (tx) => {
    const [c] = await tx<{ slot_id: string; taken_by: string; from_member: string; service: string; on_date: string; start_time: string | null }[]>`
      select c.slot_id, c.taken_by, c.from_member, v.name as service, s.on_date, s.start_time from service_covers c join service_slots s on s.id = c.slot_id join services v on v.id = s.service_id
       where c.id = ${coverId} and c.status = 'pending' for update of c`;
    if (!c) throw new Error("This offer has already been decided. Please refresh.");
    if (approve) {
      const clash = await clashFor(tx, c.slot_id, c.taken_by);
      if (clash) throw new Error(`They already have ${clash} at that time.`);
      await giveCover(tx, coverId, c.slot_id, c.taken_by, s);
    } else await tx`update service_covers set status = 'open', taken_by = null where id = ${coverId}`;
    return c;
  });
  await tell([]);
  await notifySoon([r.taken_by], { kind: "service", title: approve ? `${r.service} is yours. Thank you!` : "Someone else will cover this one", body: `${r.service}, ${slotWhen(r)}.`, url: "/services" });
  await audit(actorId, approve ? "approve_cover" : "decline_cover", "service_covers", coverId, { member: r.taken_by });
}

// ---------- Credits ----------

export type Credit = { id: string; name: string; amount: number; reason: string; created_at: Date };

export async function creditHistory(memberId?: string, limit = 30) {
  await ensureSchema();
  const sql = db();
  return sql<Credit[]>`select c.id, m.name, c.amount, c.reason, c.created_at from service_credits c join members m on m.id = c.member_id
     ${memberId ? sql`where c.member_id = ${memberId}` : sql``} order by c.created_at desc limit ${limit}`;
}

/** A manager gives credits, or takes them off when they are used. */
export async function changeCredits(actorId: string, memberId: string, amount: number, reason: string) {
  await ensureSchema();
  if (!Number.isInteger(amount) || amount === 0 || Math.abs(amount) > 1000) throw new Error("Please enter a whole number of credits.");
  if (!reason.trim()) throw new Error("Please say what it's for.");
  await db().begin(async (tx) => {
    const [m] = await tx`select 1 from members where id = ${memberId} for update`;
    if (!m) throw new Error("Please pick a person.");
    const [b] = await tx<{ n: number }[]>`select coalesce(sum(amount), 0)::int as n from service_credits where member_id = ${memberId}`;
    if (b.n + amount < 0) throw new Error(`They only have ${b.n} credit${b.n === 1 ? "" : "s"}.`);
    await tx`insert into service_credits (member_id, amount, reason, created_by) values (${memberId}, ${amount}, ${reason.trim().slice(0, 200)}, ${actorId})`;
  });
  await notifySoon([memberId], { kind: "service", title: amount > 0 ? `You got ${amount} credit${amount === 1 ? "" : "s"}` : `${-amount} credit${amount === -1 ? "" : "s"} used`, body: reason.trim(), url: "/services" });
  await audit(actorId, "change_credits", "service_credits", null, { memberId, amount });
}
