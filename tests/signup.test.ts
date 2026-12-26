import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { indianMobile } from "@/lib/phone";

describe("Indian mobile numbers", () => {
  it("accepts the ways people type them", () => {
    for (const s of ["9876543210", "98765 43210", "098765-43210", "919876543210", "+91 98765 43210", "0091 9876543210"]) expect(indianMobile(s)).toBe("+919876543210");
  });
  it("rejects anything else", () => {
    for (const s of ["", "12345", "5876543210", "98765432101", "+1 987 654 3210", "9999999999", "98765abcde", null]) expect(indianMobile(s)).toBeNull();
  });
});

const url = process.env.TEST_DATABASE_URL;
const jar = vi.hoisted(() => new Map<string, string>());
vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ get: (k: string) => (jar.has(k) ? { value: jar.get(k) } : undefined), set: (k: string, v: string) => jar.set(k, v), delete: (k: string) => jar.delete(k) }),
}));
const sent = vi.hoisted(() => [] as { to: string; text: string }[]);
vi.mock("@/lib/mailer", () => ({ sendMail: async (to: string, _s: string, text: string) => { sent.push({ to, text }); return true; } }));

(url ? describe : describe.skip)("signing up", () => {
  let sql: import("postgres").Sql;
  let A: typeof import("@/lib/auth");
  let S: typeof import("@/lib/services/signups");
  let M: typeof import("@/lib/services/members");
  let admin: string;

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    process.env.SESSION_SECRET ??= "test-secret-test-secret-test-secret!";
    const { db, ensureSchema } = await import("@/lib/db");
    sql = db();
    await ensureSchema();
    [A, S, M] = await Promise.all([import("@/lib/auth"), import("@/lib/services/signups"), import("@/lib/services/members")]);
    await sql`truncate members, signup_requests, login_codes, audit_log cascade`;
    const rows = await sql<{ id: string; name: string }[]>`
      insert into members (email, name, phone, is_resident, is_admin, active) values
        ('admin@x.in', 'Admin', '', false, true, true), ('asha@x.in', 'Asha', '98765 43210', true, false, true), ('old@x.in', 'Old Friend', '9123456780', true, false, false)
      returning id, name`;
    admin = rows.find((r) => r.name === "Admin")!.id;
  });
  afterAll(async () => { await sql?.end(); });

  /** Goes through the emailed code in a fresh browser. */
  async function proveEmail(email: string) {
    jar.clear();
    expect(await A.requestLoginCode(email)).toEqual({ ok: true });
    const code = /\d{6}/.exec(sent.filter((m) => m.to === email).at(-1)!.text)![0];
    return A.verifyLoginCode(email, code);
  }

  it("members still log straight in", async () => {
    expect(await proveEmail("asha@x.in")).toEqual({ ok: true, member: true });
    expect([...jar.keys()]).toEqual(["yoga_session"]);
  });

  it("a newcomer gets no session and no member record until approved", async () => {
    expect(await proveEmail("new@x.in")).toEqual({ ok: true, member: false });
    expect([...jar.keys()]).toEqual(["yoga_signup"]);
    expect(await A.signupEmail()).toBe("new@x.in");
    await expect(S.requestSignup("new@x.in", { name: "New Person", phone: "12345" })).rejects.toThrow(/valid Indian/);
    await expect(S.requestSignup("new@x.in", { name: "New Person", phone: "+91 9876543210" })).rejects.toThrow(/already registered/);
    await S.requestSignup("new@x.in", { name: "New Person", phone: "99887 76655" });
    await S.requestSignup("new@x.in", { name: "New Person", phone: "99887 76655" });
    expect(await S.signupStatus("new@x.in")).toBe("pending");
    await expect(S.requestSignup("other@x.in", { name: "Other", phone: "9988776655" })).rejects.toThrow(/already registered/);
    expect(await A.finishSignup()).toBe(false);
    expect(await sql`select 1 from members where email = 'new@x.in'`).toHaveLength(0);

    const [r, ...rest] = await S.pendingSignups();
    expect(rest).toEqual([]);
    await S.approveSignup(admin, r.id, { rent: 9000, formerId: null });
    await expect(S.approveSignup(admin, r.id, { rent: null, formerId: null })).rejects.toThrow(/already been handled/);
    const [m] = await sql`select phone, rent, is_admin, is_resident from members where email = 'new@x.in'`;
    expect(m).toEqual({ phone: "+919988776655", rent: 9000, is_admin: false, is_resident: true });
    expect(await A.finishSignup()).toBe(true);
    expect([...jar.keys()]).toEqual(["yoga_session"]);
  });

  it("brings back someone who left instead of making a second person", async () => {
    await S.requestSignup("newmail@x.in", { name: "Old Friend", phone: "9123456780" });
    const [r] = await S.pendingSignups();
    expect(r.former.map((f) => f.name)).toEqual(["Old Friend"]);
    await S.approveSignup(admin, r.id, { rent: null, formerId: r.former[0].id });
    expect(await sql`select email, active from members where name = 'Old Friend'`).toEqual([{ email: "newmail@x.in", active: true }]);
  });

  it("a declined person stays out", async () => {
    await S.requestSignup("stranger@x.in", { name: "Stranger", phone: "9000000001" });
    const [r] = await S.pendingSignups();
    await S.rejectSignup(admin, r.id);
    expect(await S.signupStatus("stranger@x.in")).toBe("rejected");
    await expect(S.requestSignup("stranger@x.in", { name: "Stranger", phone: "9000000002" })).rejects.toThrow(/didn't approve/);
  });

  it("adding someone by hand closes their waiting sign-up, and duplicate numbers are refused", async () => {
    await S.requestSignup("hand@x.in", { name: "Hand", phone: "9000000003" });
    const p = { name: "Hand", is_resident: true, is_admin: false, rent: null, upi_account_id: null, active: true, joined_on: null };
    await expect(M.saveMember(admin, { ...p, email: "hand@x.in", phone: "9876543210" })).rejects.toThrow(/already uses/);
    await M.saveMember(admin, { ...p, email: "hand@x.in", phone: "9000000003" });
    expect(await S.pendingSignups()).toEqual([]);
  });

  it("limits codes to unknown emails, but not to members", async () => {
    for (let i = 0; i < 5; i++) expect((await A.requestLoginCode("flood@x.in")).ok).toBe(true);
    expect((await A.requestLoginCode("flood@x.in")).ok).toBe(false);
    for (let i = 0; i < 8; i++) expect((await A.requestLoginCode("asha@x.in")).ok).toBe(true);
  });
});
