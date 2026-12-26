import { db, ensureSchema } from "../db";
import { admins, audit, notifySoon } from "../notify";
import { indianMobile, prettyPhone } from "../phone";

export type SignupRequest = { id: string; email: string; name: string; phone: string; status: "pending" | "approved" | "rejected"; created_at: Date };
export type FormerMember = { id: string; name: string; email: string; sameEmail: boolean };

/** The member (other than exceptId) who already uses this number. Older numbers were typed freely, so compare them cleaned up. */
export async function memberWithPhone(phone: string, exceptId?: string, active = true) {
  const rows = await db()<{ id: string; name: string; email: string; phone: string }[]>`
    select id, name, email, phone from members where phone <> '' and active = ${active}`;
  return rows.find((r) => r.id !== exceptId && indianMobile(r.phone) === phone) ?? null;
}

/** What the person who proved this email should see next. */
export async function signupStatus(email: string): Promise<"form" | "pending" | "approved" | "rejected"> {
  await ensureSchema();
  const sql = db();
  const [m] = await sql`select 1 from members where email = ${email} and active`;
  if (m) return "approved";
  const [r] = await sql<SignupRequest[]>`select status from signup_requests where email = ${email} order by created_at desc limit 1`;
  // "approved" without an active member means they have left since: they can ask again.
  return !r || r.status === "approved" ? "form" : r.status;
}

/** email must already be proven with a login code. Creates no member: that happens when an admin approves. */
export async function requestSignup(email: string, p: { name: string; phone: string }): Promise<void> {
  const name = p.name.trim().replace(/\s+/g, " ").slice(0, 80);
  if (name.length < 2) throw new Error("Please enter your full name.");
  const phone = indianMobile(p.phone);
  if (!phone) throw new Error("Please enter a valid Indian mobile number (10 digits).");
  const status = await signupStatus(email);
  if (status === "rejected") throw new Error("The accounts team didn't approve this sign-up. Please talk to them.");
  if (status !== "form") return; // tapped twice, or approved meanwhile
  const sql = db();
  const [taken] = await sql`select 1 from signup_requests where phone = ${phone} and status = 'pending' and email <> ${email}`;
  if (taken || (await memberWithPhone(phone))) {
    throw new Error("This number is already registered. Log in with the email the accounts team has for you, or ask them to update it.");
  }
  const [row] = await sql<{ id: string }[]>`
    insert into signup_requests (email, name, phone) values (${email}, ${name}, ${phone})
    on conflict do nothing returning id`;
  if (!row) return;
  await notifySoon(await admins(), {
    kind: "admin", title: `${name} wants to join`, body: `${prettyPhone(phone)}, ${email}. Tap to check and approve.`, url: "/admin/members", email: true,
  });
}

/** Waiting sign-ups, each with the people who left and look like the same person. */
export async function pendingSignups(): Promise<(SignupRequest & { former: FormerMember[] })[]> {
  await ensureSchema();
  const sql = db();
  const [requests, left] = await Promise.all([
    sql<SignupRequest[]>`select id, email, name, phone, status, created_at from signup_requests where status = 'pending' order by created_at`,
    sql<{ id: string; name: string; email: string; phone: string }[]>`select id, name, email, phone from members where not active`,
  ]);
  return requests.map((r) => ({
    ...r,
    former: left.filter((m) => m.email === r.email || indianMobile(m.phone) === r.phone)
      .map((m) => ({ id: m.id, name: m.name, email: m.email, sameEmail: m.email === r.email })),
  }));
}

/** Approve as a new resident, or bring back someone who left (formerId) so their history stays with them. */
export async function approveSignup(actorId: string, id: string, p: { rent: number | null; formerId: string | null }): Promise<string> {
  if (p.rent !== null && !(p.rent > 0)) throw new Error("Rent must be more than 0, or empty for the default.");
  await ensureSchema();
  const { memberId, name } = await db().begin(async (tx) => {
    const [r] = await tx<SignupRequest[]>`select * from signup_requests where id = ${id} for update`;
    if (!r || r.status !== "pending") throw new Error("This sign-up has already been handled.");
    const [same] = await tx<{ id: string; active: boolean }[]>`select id, active from members where email = ${r.email}`;
    const phoneOwner = await memberWithPhone(r.phone, same?.id);
    if (phoneOwner) throw new Error(`${phoneOwner.name} already uses this number. Fix their number first, or decline this sign-up.`);
    let memberId = same?.id;
    if (same && !same.active) {
      await tx`update members set active = true, left_on = null, is_resident = true, is_admin = false, is_service_manager = false, name = ${r.name}, phone = ${r.phone}, rent = ${p.rent} where id = ${same.id}`;
    } else if (!same && p.formerId) {
      const [back] = await tx<{ id: string }[]>`
        update members set active = true, left_on = null, is_resident = true, is_admin = false, is_service_manager = false, name = ${r.name}, email = ${r.email}, phone = ${r.phone}, rent = ${p.rent}
         where id = ${p.formerId} and not active returning id`;
      if (!back) throw new Error("That person is already active. Please refresh the page.");
      memberId = back.id;
    } else if (!same) {
      const [m] = await tx<{ id: string }[]>`
        insert into members (email, name, phone, rent, is_resident, is_admin, joined_on)
        values (${r.email}, ${r.name}, ${r.phone}, ${p.rent}, true, false, (now() at time zone 'Asia/Kolkata')::date) returning id`;
      memberId = m.id;
    } // else an admin added them by hand meanwhile: just close the request
    await tx`update signup_requests set status = 'approved', member_id = ${memberId!}, decided_by = ${actorId}, decided_at = now() where id = ${id}`;
    return { memberId: memberId!, name: r.name };
  });
  await audit(actorId, "approve_signup", "members", memberId, { request: id, rent: p.rent });
  await notifySoon([memberId], { kind: "welcome", title: "Your sign-up is approved", body: "Hare Krishna! You can now open YOGA Accounts and log in with this email.", url: "/", email: true });
  return name;
}

export async function rejectSignup(actorId: string, id: string): Promise<void> {
  await ensureSchema();
  const [r] = await db()<{ id: string }[]>`
    update signup_requests set status = 'rejected', decided_by = ${actorId}, decided_at = now() where id = ${id} and status = 'pending' returning id`;
  if (!r) throw new Error("This sign-up has already been handled.");
  await audit(actorId, "reject_signup", "signup_requests", id);
}
