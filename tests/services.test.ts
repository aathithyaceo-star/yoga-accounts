// Services end to end against a real Postgres. Runs only when TEST_DATABASE_URL is set.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const url = process.env.TEST_DATABASE_URL;
const mails = vi.hoisted(() => [] as { to: string; subject: string; method?: string; ics?: string }[]);
vi.mock("@/lib/mailer", () => ({
  mailAddress: () => "yoga@x.in",
  sendMail: async (to: string, subject: string, _t: string, i?: { method: string; content: string }) => { mails.push({ to, subject, method: i?.method, ics: i?.content }); return true; },
}));

(url ? describe : describe.skip)("weekly services", () => {
  let sql: import("postgres").Sql;
  let R: typeof import("@/lib/services/roster");
  let C: typeof import("@/lib/services/covers");
  let J: typeof import("@/lib/services/service-jobs");
  let M: typeof import("@/lib/services/members");
  let St: typeof import("@/lib/settings");
  const id: Record<string, string> = {};
  // The database uses the real clock, so the plan is for next week.
  let week: string;
  const day = (n: number) => new Date(Date.parse(week + "T00:00:00Z") + n * 86400000).toISOString().slice(0, 10);
  const inbox = async (who: string) => (await sql<{ title: string }[]>`select title from notifications where member_id = ${id[who]} order by created_at desc, id`).map((x) => x.title);
  const credits = async (who: string) => (await sql<{ n: number }[]>`select coalesce(sum(amount), 0)::int as n from service_credits where member_id = ${id[who]}`)[0].n;
  const nameOf = (x: string) => Object.keys(id).find((k) => id[k] === x)!;
  const setOwner = async (slot: string, who: string) => sql`update service_slots set member_id = ${id[who]} where id = ${slot}`;

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    process.env.SESSION_SECRET = "x".repeat(40);
    const { db, ensureSchema } = await import("@/lib/db");
    sql = db();
    await ensureSchema();
    [R, C, J, M, St] = await Promise.all([import("@/lib/services/roster"), import("@/lib/services/covers"), import("@/lib/services/service-jobs"), import("@/lib/services/members"), import("@/lib/settings")]);
    const { addDays, todayIST, weekStart } = await import("@/lib/dates");
    week = addDays(weekStart(todayIST()), 7);
    await sql`truncate members, service_weeks, service_slots, service_invites, audit_log, job_runs cascade`;
    await sql`update services set active = true, start_time = case when name = 'Evening offering' then '16:30' else start_time end`;
    await sql`delete from settings where key like 'service_%'`;
    const names = ["asha", "bala", "chitra", "dev", "esha", "firoz"];
    for (const n of names) [{ id: id[n] }] = await sql<{ id: string }[]>`insert into members (email, name) values (${n + "@x.in"}, ${n}) returning id`;
    [{ id: id.boss }] = await sql<{ id: string }[]>`insert into members (email, name, is_resident, is_service_manager) values ('boss@x.in', 'boss', false, true) returning id`;
  });
  afterAll(async () => { await sql?.end(); });

  it("starts with the community's list", async () => {
    expect((await R.listServices()).map((s) => s.name)).toContain("Deity wake up");
    expect(await R.listServices()).toHaveLength(8);
    expect((await R.listServices()).every((s) => s.start_time)).toBe(true);
  });

  it("drafts a week within the limits, and nobody hears of it until it's published", async () => {
    // Only two services, so six people can fill the 14 turns.
    await sql`update services set active = name in ('Deity wake up', 'Evening offering')`;
    const v = Object.fromEntries((await R.listServices()).map((s) => [s.name, s.id]));
    await R.saveResidentTable(id.boss, [
      { id: id.asha, max: 1, allowed: Object.values(v) }, { id: id.bala, max: null, allowed: [v["Evening offering"]] },
    ], Object.values(v));
    await R.savePreferences(id.chitra, [v["Deity wake up"]], true);
    await expect(R.savePreferences(id.bala, [v["Deity wake up"]], true)).rejects.toThrow(/can't pick/);
    await C.addLeave(id.dev, day(0), day(3), "Home");
    expect(await R.planWeek(id.boss, week)).toEqual({ filled: 14, empty: 0 });
    const slots = await R.slotsWhere({ week });
    const of = (k: string) => slots.filter((s) => s.member_id === id[k]);
    expect(of("asha").length).toBeLessThanOrEqual(1);
    expect(of("bala").every((s) => s.service === "Evening offering")).toBe(true);
    expect(of("dev").every((s) => s.on_date > day(3))).toBe(true);
    expect(await R.slotsWhere({ upcoming: true })).toHaveLength(0);
    expect(mails).toHaveLength(0);
  });

  it("keeps hand-picked turns when planning again", async () => {
    const [s] = (await R.slotsWhere({ week })).filter((x) => x.service === "Evening offering" && x.on_date === day(6));
    await R.assignByHand(id.boss, s.id, id.bala);
    await R.planWeek(id.boss, week);
    expect((await R.slotsWhere({ id: s.id }))[0]).toMatchObject({ member_id: id.bala, pinned: true });
  });

  it("publishing tells everyone once and sends a calendar invite per turn", async () => {
    await R.publishWeek(id.boss, week);
    await expect(R.publishWeek(id.boss, week)).rejects.toThrow(/already published/);
    expect((await inbox("chitra"))[0]).toMatch(/^Your .*services? for the week of/);
    expect(mails.filter((m) => m.method === "REQUEST")).toHaveLength(14);
  });

  it("plans the real list: two for vessel washing, three on Sundays, and nobody in two places at 8 PM", async () => {
    await sql`update services set active = true`;
    const far = day(7);
    await St.saveSettings({ service_weekly_max: 21 });
    expect(await R.planWeek(id.boss, far)).toMatchObject({ empty: 0, filled: 58 });
    const slots = await R.slotsWhere({ week: far });
    const wash = (d: string) => slots.filter((s) => s.service === "Vessel washing" && s.on_date === d);
    expect([wash(day(7)).length, wash(day(13)).length]).toEqual([2, 3]);
    for (let i = 7; i < 14; i++) {
      const eight = slots.filter((s) => s.on_date === day(i) && s.start_time === "20:00:00").map((s) => s.member_id);
      expect(new Set(eight).size).toBe(eight.length);
    }
    await sql`delete from service_weeks where week_start = ${far}`;
    await St.saveSettings({ service_weekly_max: 3 });
    await sql`update services set active = name in ('Deity wake up', 'Evening offering')`;
  });

  it("an emergency goes to everyone who can, and the first to accept gets it with credits", async () => {
    mails.length = 0;
    const slots = await R.slotsWhere({ week });
    const s = slots.find((x) => x.service === "Deity wake up" && x.on_date === day(1))!;
    const from = nameOf(s.member_id!);
    const before = s.member_id;
    await C.cantDoIt(before!, s.id, "Fever");
    await expect(C.cantDoIt(before!, s.id, "")).rejects.toThrow(/isn't yours/);
    expect(await inbox("bala")).not.toContain("Can you cover Deity wake up?"); // doesn't do this service
    expect(await inbox("dev")).not.toContain("Can you cover Deity wake up?");  // away
    expect(await inbox("boss")).toContain(`${from} can't do Deity wake up`);
    expect(mails.find((m) => m.method === "CANCEL")?.to).toBe(`${from}@x.in`);
    const cover = (await R.slotsWhere({ id: s.id }))[0].cover_id!;
    await expect(C.takeCover(id.bala, cover)).rejects.toThrow(/can't take/);
    await expect(C.takeCover(id.dev, cover)).rejects.toThrow(/away/);
    const able = ["asha", "chitra", "esha", "firoz"].filter((k) => k !== from);
    for (const k of able) expect(await inbox(k)).toContain("Can you cover Deity wake up?");
    const tries = await Promise.allSettled(able.map((k) => C.takeCover(id[k], cover)));
    expect(tries.filter((t) => t.status === "fulfilled")).toHaveLength(1);
    const winner = able[tries.findIndex((t) => t.status === "fulfilled")];
    expect((await R.slotsWhere({ id: s.id }))[0]).toMatchObject({ member_id: id[winner], cover_id: null });
    expect(await credits(winner)).toBe(5);
    expect((await inbox(from))[0]).toBe(`${winner} is covering for you`);
    // Dropping it again takes the credit back.
    await C.cantDoIt(id[winner], s.id, "");
    expect(await credits(winner)).toBe(0);
  });

  it("someone who changes their mind gets the turn back without credits", async () => {
    const [s] = (await R.slotsWhere({ week, openOnly: true }));
    expect(await C.takeCover(s.cover_from!, s.cover_id!)).toBe(true);
    expect((await R.slotsWhere({ id: s.id }))[0].member_id).toBe(s.cover_from);
    expect(await credits(nameOf(s.cover_from!))).toBe(0);
  });

  it("with approval on, a manager decides", async () => {
    await St.saveSettings({ service_cover_approval: true });
    const s = (await R.slotsWhere({ week })).find((x) => x.service === "Evening offering" && x.on_date === day(2) && x.member_id)!;
    await setOwner(s.id, "esha");
    await C.cantDoIt(id.esha, s.id, "");
    const cover = (await R.slotsWhere({ id: s.id }))[0].cover_id!;
    expect(await C.takeCover(id.firoz, cover)).toBe(false);
    expect((await R.slotsWhere({ id: s.id }))[0]).toMatchObject({ member_id: null, cover_status: "pending", cover_by_name: "firoz" });
    await C.decideCover(id.boss, cover, true);
    expect((await R.slotsWhere({ id: s.id }))[0].member_id).toBe(id.firoz);
    expect(await credits("firoz")).toBe(5);
    await C.changeCredits(id.boss, id.firoz, -2, "Used");
    expect(await credits("firoz")).toBe(3);
    await expect(C.changeCredits(id.boss, id.firoz, -4, "Used")).rejects.toThrow(/only have 3/);
    await St.saveSettings({ service_cover_approval: false });
  });

  it("leave opens the turns in it, and filling gaps finds someone else", async () => {
    const mine = (await R.slotsWhere({ week, member: id.chitra })).length;
    expect(mine).toBeGreaterThan(0);
    expect(await C.addLeave(id.chitra, day(0), null, "")).toBe(mine);
    expect(await R.slotsWhere({ member: id.chitra, upcoming: true })).toHaveLength(0);
    const kept = (await R.slotsWhere({ week })).filter((s) => s.member_id).map((s) => [s.id, s.member_id]);
    await St.saveSettings({ service_weekly_max: 7 });
    await R.planWeek(id.boss, week);
    const after = await R.slotsWhere({ week });
    for (const [k, m] of kept) expect(after.find((x) => x.id === k)!.member_id).toBe(m);
    expect(after.filter((s) => !s.member_id)).toHaveLength(0);
    expect(after.some((s) => s.cover_id || s.member_id === id.chitra)).toBe(false);
  });

  it("a new time moves people's calendars, and switching a service off cancels it", async () => {
    mails.length = 0;
    const v = (await R.listServices()).find((x) => x.name === "Evening offering")!;
    await R.saveService(id.boss, { ...v, start_time: "18:30" });
    const slots = (await R.slotsWhere({ week })).filter((s) => s.service_id === v.id);
    expect(slots[0].starts_at.toISOString()).toBe(`${day(0)}T13:00:00.000Z`);
    expect(mails.filter((m) => m.ics?.includes("T130000Z") && m.ics.includes("SEQUENCE:1"))).not.toHaveLength(0);
    mails.length = 0;
    await R.saveService(id.boss, { ...v, active: false });
    expect(mails.filter((m) => m.method === "CANCEL")).toHaveLength(7);
    expect((await R.slotsWhere({ week })).some((s) => s.service_id === v.id)).toBe(false);
  });

  it("reminds once, 30 minutes before, and warns managers about an empty turn", async () => {
    const [a, b] = await R.slotsWhere({ week });
    await setOwner(a.id, "asha");
    await sql`update service_slots set member_id = null where id = ${b.id}`;
    await sql`update service_slots set starts_at = now() + interval '40 minutes', ends_at = now() + interval '70 minutes', reminded_at = null where id in (${a.id}, ${b.id})`;
    expect(await J.runTick()).toMatchObject({ reminded: 0, empty: 0 });
    await sql`update service_slots set starts_at = now() + interval '29 minutes' where id in (${a.id}, ${b.id})`;
    expect((await Promise.all([J.runTick(), J.runTick()])).reduce((t, r) => t + r.reminded + r.empty, 0)).toBe(2);
    expect((await inbox("asha"))[0]).toBe("Deity wake up at 4:20 AM");
    expect((await inbox("boss"))[0]).toBe("Nobody for Deity wake up");
  });

  it("the scheduler calls the app only when something is due", async () => {
    await sql.unsafe(`create schema if not exists net; create or replace function net.http_get(url text, params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 1) returns bigint language sql as 'select 1::bigint'`);
    const cmd = J.tickCommand("https://app/api/cron/tick", "to'ken");
    expect(await sql.unsafe(cmd)).toHaveLength(0);
    await sql`update service_slots set reminded_at = null where starts_at < now() + interval '30 minutes'`;
    expect(await sql.unsafe(cmd)).toHaveLength(1);
    await sql`update service_slots set reminded_at = now()`;
  });

  it("someone who moves out loses their coming turns", async () => {
    const m = (await M.getMember(id.asha))!;
    await M.saveMember(id.boss, { ...m, is_admin: true }).catch(() => {});
    const [s] = (await R.slotsWhere({ week })).filter((x) => x.on_date === day(5));
    await setOwner(s.id, "firoz");
    await M.saveMember(id.asha, { ...(await M.getMember(id.firoz))!, active: false });
    expect((await R.slotsWhere({ id: s.id }))[0]).toMatchObject({ member_id: null, cover_status: "open", cover_reason: "Moved out" });
  });

  it("drafts next week by itself on the chosen day only", async () => {
    await sql`truncate service_weeks cascade`;
    const { addDays } = await import("@/lib/dates");
    const sat = addDays(week, -2);
    expect(await J.draftNextWeek(addDays(sat, -1))).toBeNull();
    expect(await J.draftNextWeek(sat)).toBe(week);
    expect(await J.draftNextWeek(sat)).toBeNull();
    expect(await R.weekStatus(week)).toBe("draft");
  });
});
