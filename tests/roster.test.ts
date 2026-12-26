import { describe, expect, it } from "vitest";
import { assignWeek, clash, isAway, type RosterPerson, type RosterSlot } from "@/lib/domain/roster";
import { buildInvite } from "@/lib/domain/ics";
import { niceDay, niceTime, weekStart } from "@/lib/dates";

const DATES = ["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03"];
const DAILY: [string, number | null][] = [["wake", 260], ["morning", 465], ["evening", null], ["milk", 1200], ["hall", 1230], ["wash1", null], ["wash2", null], ["mop", null]];
const slot = (service: string, date: string, start: number | null, o: Partial<RosterSlot> = {}): RosterSlot =>
  ({ id: `${service}|${date}`, service, date, start, end: start === null ? null : start + 30, member: null, ...o });
/** The real list: 8 daily services and 2 on Sundays, 58 turns. */
const week = () => [...DATES.flatMap((d) => DAILY.map(([s, t]) => slot(s, d, t))), slot("cook", DATES[6], 360), slot("wash3", DATES[6], null)];
const person = (id: string, o: Partial<RosterPerson> = {}): RosterPerson => ({ id, max: 3, fixedMax: false, cannot: [], prefs: [], away: [], recent: {}, ...o });
const crowd = (n: number, o: (i: number) => Partial<RosterPerson> = () => ({})) => Array.from({ length: n }, (_, i) => person(`p${i}`, o(i)));

function check(people: RosterPerson[], slots: RosterSlot[], got: Map<string, string>, over = false) {
  const by = new Map<string, RosterSlot[]>();
  for (const s of slots) { const m = s.member ?? got.get(s.id); if (m) by.set(m, [...(by.get(m) ?? []), s]); }
  for (const p of people) {
    const mine = by.get(p.id) ?? [];
    if (!over || p.fixedMax) expect(mine.length).toBeLessThanOrEqual(p.max);
    for (const s of mine) {
      expect(p.cannot).not.toContain(s.service);
      expect(isAway(p, s.date)).toBe(false);
      for (const t of mine) if (s !== t) expect(clash(s, t)).toBe(false);
    }
  }
  return by;
}

describe("sharing out the week", () => {
  it("fills every turn for 25 residents within all limits, and shares evenly", () => {
    const people = crowd(25, (i) => ({
      ...(i < 3 ? { max: 1, fixedMax: true } : i < 5 ? { max: 2, fixedMax: true } : {}),
      cannot: i % 4 === 0 ? ["wake", "cook"] : [], prefs: i % 2 ? ["morning", "milk", "wash1"] : [],
      away: i === 7 ? [{ from: "2026-12-30", to: null }] : [],
    }));
    const slots = week();
    const t0 = performance.now();
    const got = assignWeek(people, slots, { seed: "a", allowExtra: false });
    expect(performance.now() - t0).toBeLessThan(5000);
    expect(got.size).toBe(58);
    const by = check(people, slots, got);
    const plain = people.filter((p) => p.max === 3 && !p.away.length).map((p) => by.get(p.id)?.length ?? 0);
    expect(Math.max(...plain) - Math.min(...plain)).toBeLessThanOrEqual(1);
    // Two on one day only when it can't be helped.
    for (const list of by.values()) expect(new Set(list.map((s) => s.date)).size).toBe(list.length);
  });

  it("leaves gaps when there aren't enough people, or goes over the default limit when allowed", () => {
    const people = crowd(12, (i) => (i === 0 ? { max: 1, fixedMax: true } : {}));
    const slots = week();
    const gaps = assignWeek(people, slots, { seed: "a", allowExtra: false });
    expect(gaps.size).toBe(34);
    check(people, slots, gaps);
    const all = assignWeek(people, slots, { seed: "a", allowExtra: true });
    expect(all.size).toBe(58);
    expect(check(people, slots, all, true).get("p0")!.length).toBeLessThanOrEqual(1);
  });

  it("moves others around when only one person can do a service", () => {
    const slots = [slot("mop", DATES[0], null), slot("cook", DATES[6], 360)];
    const people = [person("cook", { max: 1 }), person("other", { max: 1, cannot: ["cook"] })];
    expect(assignWeek(people, slots, { seed: "a", allowExtra: false })).toEqual(new Map([["mop|2026-12-28", "other"], ["cook|2027-01-03", "cook"]]));
  });

  it("gives people their top choices", () => {
    const people = crowd(20, (i) => ({ prefs: [["wake", "morning", "evening"], ["milk", "hall", "mop"], ["wash1", "wash2", "mop"]][i % 3] }));
    const slots = week();
    const got = assignWeek(people, slots, { seed: "a", allowExtra: false });
    const liked = slots.filter((s) => people.find((p) => p.id === got.get(s.id))?.prefs.includes(s.service)).length;
    expect(got.size).toBe(58);
    expect(liked).toBeGreaterThan(45);
  });

  it("keeps decided turns, and never gives a turn back to someone who can't do it", () => {
    const slots = [slot("wake", DATES[0], 260, { member: "p0" }), slot("cook", DATES[0], 270), slot("mop", DATES[1], null, { notFor: ["p1"] })];
    const people = crowd(2);
    const got = assignWeek(people, slots, { seed: "a", allowExtra: false });
    expect(got.get("cook|2026-12-28")).toBe("p1"); // p0 is busy then
    expect(got.get("mop|2026-12-29")).toBe("p0");
    expect(got.has("wake|2026-12-28")).toBe(false);
  });

  it("rotates: whoever did a service in the last weeks gets another one", () => {
    const people = [person("a", { recent: { mop: 3 }, max: 1 }), person("b", { recent: { cook: 3 }, max: 1 })];
    const got = assignWeek(people, [slot("mop", DATES[0], null), slot("cook", DATES[1], 360)], { seed: "a", allowExtra: false });
    expect([...got.values()]).toHaveLength(2);
    expect(got.get("mop|2026-12-28")).toBe("b");
  });
});

describe("calendar invites", () => {
  const e = { slot_id: "s", member_id: "m", method: "REQUEST" as const, seq: 0, title: "Night milk, deity rest; ॐ".padEnd(80, "ॐ"), on_date: "2026-12-28", timed: true, starts_at: new Date("2026-12-28T20:00:00+05:30"), ends_at: new Date("2026-12-28T20:30:00+05:30"), email: "a@x.in", name: 'Asha "A" Rao' };
  const o = { organizer: "g@x.in", url: "https://app/services", now: new Date("2026-12-26T00:00:00Z") };
  it("is a valid invitation in UTC with short lines", () => {
    const ics = buildInvite(e, o);
    expect(ics).toContain("DTSTART:20261228T143000Z\r\nDTEND:20261228T150000Z");
    expect(ics).toContain("SUMMARY:Night milk\\, deity rest\\;");
    for (const l of ics.split("\r\n")) expect(Buffer.byteLength(l)).toBeLessThanOrEqual(75);
  });
  it("is all day without a time, and cancels with the same id", () => {
    const ics = buildInvite({ ...e, timed: false, method: "CANCEL", seq: 1 }, o);
    expect(ics).toContain("DTSTART;VALUE=DATE:20261228\r\nDTEND;VALUE=DATE:20261229");
    expect(ics).toContain("UID:s-m@yoga-services\r\nSEQUENCE:1");
    expect(ics).toContain("STATUS:CANCELLED");
  });
});

it("weeks start on Monday", () => {
  expect(["2026-12-27", "2026-12-28", "2027-01-03"].map(weekStart)).toEqual(["2026-12-21", "2026-12-28", "2026-12-28"]);
  expect([niceDay("2026-12-28"), niceTime("00:05:00"), niceTime("20:30:00")]).toEqual(["Mon 28 Dec", "12:05 AM", "8:30 PM"]);
});
