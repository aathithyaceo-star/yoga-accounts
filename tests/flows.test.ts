// End-to-end money flows against a real Postgres. Runs only when TEST_DATABASE_URL is set.
import { beforeAll, afterAll, describe, expect, it, vi } from "vitest";

const url = process.env.TEST_DATABASE_URL;
const d = url ? describe : describe.skip;

d("money flows", () => {
  let sql: import("postgres").Sql;
  let L: typeof import("@/lib/services/ledger");
  let C: typeof import("@/lib/services/claims");
  let S: typeof import("@/lib/services/splits");
  let J: typeof import("@/lib/services/jobs");
  let R: typeof import("@/lib/services/rent-requests");
  const id: Record<string, string> = {};

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-26T10:00:00+05:30"));
    const { db, ensureSchema } = await import("@/lib/db");
    sql = db();
    await ensureSchema();
    L = await import("@/lib/services/ledger");
    C = await import("@/lib/services/claims");
    S = await import("@/lib/services/splits");
    J = await import("@/lib/services/jobs");
    R = await import("@/lib/services/rent-requests");
    await sql`truncate members, rent_charges, payments, adjustments, reimbursements, splits, split_shares, commitments, notifications, reminder_log, job_runs, audit_log cascade`;
    const rows = await sql<{ id: string; name: string }[]>`
      insert into members (email, name, is_resident, is_admin, rent) values
        ('asha@x.in', 'Asha Rao', true, false, null),
        ('bala@x.in', 'Bala K', true, false, 9000),
        ('chitra@x.in', 'Chitra M', true, false, null),
        ('admin@x.in', 'Admin Team', false, true, null)
      returning id, name`;
    for (const r of rows) id[r.name.split(" ")[0].toLowerCase()] = r.id;
  });
  afterAll(async () => { await sql?.end(); });

  const bal = async (k: string) => (await L.balanceOf(id[k])).balance;

  it("adds rent on the 25th and reminds everyone, with default and custom rent", async () => {
    const r = await J.runDaily("2026-12-25");
    expect(r.rent).toEqual({ cycle: "2027-01", added: 3 });
    expect(r.reminders.map((x) => x.kind)).toEqual(["rent", "rent", "rent"]);
    expect(await bal("asha")).toBe(11500);
    expect(await bal("bala")).toBe(9000);
    expect((await J.runDaily("2026-12-25")).skipped).toBe(true);
  });

  it("a reported payment counts only after the admin approves it; partial balance carries forward", async () => {
    const p = await L.reportPayment(id.asha, { amount: 6000, paid_on: "2026-12-26", method: "upi", upi_account_id: null, utr: "123456789012", note: "", proof_path: "proofs/a.png" });
    expect(p.status).toBe("pending");
    expect(await bal("asha")).toBe(11500);
    const [n] = await sql`select title from notifications where member_id = ${id.admin} order by created_at desc limit 1`;
    expect(n.title).toBe("Asha Rao paid ₹6,000");
    await expect(L.reportPayment(id.bala, { amount: 1, paid_on: "2026-12-26", method: "upi", upi_account_id: null, utr: "123456789012", note: "", proof_path: null })).rejects.toThrow(/already been recorded/);
    await L.decidePayment(id.admin, p.id, "confirmed");
    expect(await bal("asha")).toBe(5500);
    const c = await L.reportPayment(id.bala, { amount: 9000, paid_on: "2026-12-26", method: "cash", upi_account_id: null, utr: null, note: "", proof_path: null });
    await L.decidePayment(id.admin, c.id, "confirmed");
    expect(await bal("bala")).toBe(0);
  });

  it("follow-ups every 2 days, skipped while a promise is pending, then on the promised day", async () => {
    await L.setCommitment(id.chitra, id.chitra, "2026-12-30", null, "salary");
    const r26 = await J.runDaily("2026-12-26");
    expect(r26.reminders).toEqual([]);
    const r27 = await J.runDaily("2026-12-27");
    expect(r27.reminders.map((x) => x.member)).toEqual(["Asha Rao"]);
    expect((await J.runDaily("2026-12-29")).reminders.map((x) => x.member)).toEqual(["Asha Rao"]);
    const r30 = await J.runDaily("2026-12-30");
    expect(r30.reminders.find((x) => x.member === "Chitra M")?.kind).toBe("promise");
    const r31 = await J.runDaily("2026-12-31");
    expect(r31.promisesClosed).toBe(1);
    expect(r31.reminders.map((x) => x.member)).toEqual(["Asha Rao"]);
    // Chitra's follow-ups resume 2 days after her promised day.
    expect((await J.runDaily("2027-01-01")).reminders.map((x) => x.member)).toEqual(["Chitra M"]);
  });

  it("reimbursements stay separate from rent unless the admin chooses rent", async () => {
    const a = await C.submitClaim(id.asha, { category: "G", event: "Sunday feast", description: "Rice", amount: 1200, spent_on: "2026-12-20", bill_path: null });
    const b = await C.submitClaim(id.chitra, { category: "V", event: "", description: "Fruits", amount: 800, spent_on: "2026-12-20", bill_path: null });
    expect(await bal("asha")).toBe(5500);
    await C.decideClaim(id.admin, a, "payout", "");
    expect(await bal("asha")).toBe(5500);
    await C.decideClaim(id.admin, b, "rent", "");
    expect(await bal("chitra")).toBe(11500 - 800);
    await expect(C.decideClaim(id.admin, b, "reject", "")).rejects.toThrow(/already approved/);
  });

  it("splits: direct by default, admin can move a share to rent", async () => {
    const sid = await S.createSplit(id.asha, { payerId: id.asha, description: "Cab to temple", total: 300, spent_on: "2026-12-28", mode: "equal", people: [id.asha, id.bala, id.chitra], values: {} });
    const mine = await S.balancesWithOthers(id.asha);
    expect(mine.owedToMe.map((x) => x.amount)).toEqual([100, 100]);
    expect(await bal("bala")).toBe(0);
    const shares = (await S.splitsFor(id.asha)).find((s) => s.id === sid)!.shares;
    const bala = shares.find((s) => s.member_id === id.bala)!;
    const chitra = shares.find((s) => s.member_id === id.chitra)!;
    await S.markSharePaid(id.bala, bala.id);
    await S.confirmShare(id.asha, bala.id, false);
    await S.shareViaRent(id.admin, chitra.id);
    expect(await bal("chitra")).toBe(11500 - 800 + 100);
    expect(await bal("asha")).toBe(5500 - 100);
    expect((await S.balancesWithOthers(id.asha)).owedToMe).toEqual([]);
  });

  describe("short-stay rent requests", () => {
    const ask = (k: string, days: number, cycle = "2027-01") => R.requestShortStay(id[k], cycle, days, "");
    const lastNotice = async (k: string) => (await sql`select title, body from notifications where member_id = ${id[k]} order by created_at desc limit 1`)[0];

    it("changes the rent only after an admin approves, and keeps part payments", async () => {
      const before = await bal("asha"); // paid part of her 11,500 already
      const q = await ask("asha", 15);
      expect(await lastNotice("admin")).toMatchObject({ title: "Asha Rao asks for ₹9,500 rent", body: "Stayed 15 days in Dec 2026. Tap to review." });
      expect(await bal("asha")).toBe(before);
      await expect(ask("asha", 3)).rejects.toThrow(/already asked/);
      await R.decideShortStay(id.admin, q, "approved", "");
      expect(await bal("asha")).toBe(before - 2000);
      expect(await lastNotice("asha")).toMatchObject({ title: "Your Jan 2027 rent is now ₹9,500", body: `You have ₹${(before - 2000).toLocaleString("en-IN")} left to pay.` });
      expect((await L.rentHistory(id.asha)).map((h) => h.text)).toContain("Rent Jan 2027 (stayed 15 days in Dec 2026)");
      await expect(R.decideShortStay(id.admin, q, "approved", "")).rejects.toThrow(/already been decided/);
      expect(await bal("asha")).toBe(before - 2000);
    });

    it("someone who already paid in full gets the difference as credit; adding rent again doesn't undo it", async () => {
      expect(await bal("bala")).toBe(0); // own rent of 9,000, fully paid
      await expect(ask("bala", 10)).rejects.toThrow(/already ₹9,000/); // 9,500 would be more than he pays
      await R.decideShortStay(id.admin, await ask("bala", 6), "approved", "");
      expect(await bal("bala")).toBe(-2000);
      expect((await lastNotice("bala")).body).toBe("You have ₹2,000 extra, which carries forward to your next rent.");
      expect((await L.generateRent("2027-01", null)).added).toBe(0);
      expect(await bal("bala")).toBe(-2000);
    });

    it("rejecting or withdrawing leaves the rent alone, and they can ask again", async () => {
      const before = await bal("chitra");
      await expect(ask("chitra", 16)).rejects.toThrow(/15 days or less/);
      await expect(ask("chitra", NaN)).rejects.toThrow(/how many days/);
      await expect(ask("chitra", 5, "2026-12")).rejects.toThrow(/refresh/);
      await R.decideShortStay(id.admin, await ask("chitra", 5), "rejected", "You were here on the 20th");
      expect((await R.shortStayFor(id.chitra))?.request).toMatchObject({ status: "rejected", admin_note: "You were here on the 20th" });
      const q = await ask("chitra", 5);
      await R.withdrawShortStay(id.bala, q); // someone else can't withdraw it
      expect(await R.pendingRentRequests()).toMatchObject([{ id: q, rent: 11500, new_amount: 7000, balance: before }]);
      await R.withdrawShortStay(id.chitra, q);
      await expect(R.decideShortStay(id.admin, q, "approved", "")).rejects.toThrow(/withdrawn/);
      expect(await bal("chitra")).toBe(before);
    });
  });
});
