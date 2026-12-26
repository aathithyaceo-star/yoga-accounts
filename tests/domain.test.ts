import { describe, expect, it } from "vitest";
import { computeShares, netPairs } from "@/lib/domain/splits";
import { reminderKind } from "@/lib/domain/reminders";
import { rentForStay } from "@/lib/domain/short-stay";
import { cycleFor, ordinal, previousCycle, todayIST } from "@/lib/dates";

describe("splits", () => {
  it("splits equally and gives leftover paise to the payer", () => {
    expect(computeShares(1000, "equal", ["a", "b", "c"], "a")).toEqual({ a: 333.34, b: 333.33, c: 333.33 });
  });
  it("splits by shares", () => {
    expect(computeShares(900, "shares", ["a", "b"], "a", { a: 1, b: 2 })).toEqual({ a: 300, b: 600 });
  });
  it("requires exact amounts to add up", () => {
    expect(() => computeShares(100, "exact", ["a", "b"], "a", { a: 30, b: 30 })).toThrow(/add up/);
    expect(computeShares(100, "exact", ["a", "b"], "a", { a: 30, b: 70 })).toEqual({ a: 30, b: 70 });
  });
  it("needs someone other than the payer", () => {
    expect(() => computeShares(100, "equal", ["a"], "a")).toThrow();
  });
  it("nets debts between two people", () => {
    expect(netPairs([{ from: "a", to: "b", amount: 100 }, { from: "b", to: "a", amount: 30 }])).toEqual([{ from: "a", to: "b", amount: 70 }]);
  });
});

describe("reminders", () => {
  const base = { rentDay: 25, followupEvery: 2, lastReminder: null as string | null, promiseDate: null as string | null };
  it("first reminder on rent day, follow-ups every 2 days", () => {
    expect(reminderKind({ ...base, today: "2026-12-25", balance: 100 })).toBe("rent");
    expect(reminderKind({ ...base, today: "2026-12-26", balance: 100, lastReminder: "2026-12-25" })).toBeNull();
    expect(reminderKind({ ...base, today: "2026-12-27", balance: 100, lastReminder: "2026-12-25" })).toBe("followup");
  });
  it("pauses until a promised date and resumes after", () => {
    expect(reminderKind({ ...base, today: "2027-01-03", balance: 100, lastReminder: "2026-12-27", promiseDate: "2027-01-05" })).toBeNull();
    expect(reminderKind({ ...base, today: "2027-01-05", balance: 100, lastReminder: "2026-12-27", promiseDate: "2027-01-05" })).toBe("promise");
    expect(reminderKind({ ...base, today: "2027-01-06", balance: 100, lastReminder: "2027-01-05", promiseDate: "2027-01-05" })).toBeNull();
    expect(reminderKind({ ...base, today: "2027-01-07", balance: 100, lastReminder: "2027-01-05", promiseDate: "2027-01-05" })).toBe("followup");
  });
  it("nothing when paid", () => {
    expect(reminderKind({ ...base, today: "2026-12-25", balance: 0 })).toBeNull();
  });
});

describe("short stays", () => {
  it("under a week, up to 15 days, and longer", () => {
    const r = { short_stay_rent: 9500, very_short_stay_rent: 7000 };
    expect([0, 6, 7, 15, 16, 31].map((d) => rentForStay(d, r))).toEqual([7000, 7000, 9500, 9500, null, null]);
  });
  it("looks at the month before the rent's month", () => {
    expect(previousCycle("2027-01")).toBe("2026-12");
    expect(previousCycle("2026-11")).toBe("2026-10");
  });
});

describe("dates", () => {
  it("labels rent added in December as January", () => {
    expect(cycleFor("2026-12-25", "next")).toBe("2027-01");
    expect(cycleFor("2026-12-25", "current")).toBe("2026-12");
  });
  it("formats ordinals and India dates", () => {
    expect(ordinal(2)).toBe("2nd");
    expect(todayIST(new Date("2026-12-12T20:00:00Z"))).toBe("2026-12-13");
  });
});

