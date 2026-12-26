import { db } from "../db";
import { audit } from "../notify";
import { normalizeEmail } from "../auth";

export type Member = {
  id: string; email: string; name: string; phone: string; is_resident: boolean; is_admin: boolean;
  rent: number | null; upi_account_id: string | null; email_notifications: boolean; active: boolean; joined_on: string | null;
};
export type UpiAccount = { id: string; label: string; upi_id: string; payee_name: string; bank: string; is_default: boolean; active: boolean };

export async function listMembers(includeInactive = false) {
  return db()<(Member & { balance: number; pending: number; promise_date: string | null })[]>`
    select m.*, coalesce(b.balance, 0) as balance, coalesce(b.pending, 0) as pending, c.promise_date
      from members m left join member_balances b on b.member_id = m.id
      left join commitments c on c.member_id = m.id and c.status = 'active'
     where ${includeInactive} or m.active
     order by m.active desc, m.is_resident desc, m.name`;
}

export async function getMember(id: string) {
  const [m] = await db()<Member[]>`select * from members where id = ${id}`;
  return m ?? null;
}

export async function residents() {
  return db()<{ id: string; name: string }[]>`select id, name from members where active and is_resident order by name`;
}

export async function saveMember(actorId: string, m: { id?: string; email: string; name: string; phone: string; is_resident: boolean; is_admin: boolean; rent: number | null; upi_account_id: string | null; active: boolean; joined_on: string | null }) {
  const email = normalizeEmail(m.email);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error("Please enter a valid email.");
  if (!m.name.trim()) throw new Error("Please enter a name.");
  if (m.rent !== null && !(m.rent > 0)) throw new Error("Rent must be more than 0, or empty for the default.");
  const sql = db();
  const [dup] = await sql`select 1 from members where email = ${email} and id <> ${m.id ?? "00000000-0000-0000-0000-000000000000"}`;
  if (dup) throw new Error("Someone with this email already exists.");
  if (m.id && m.id === actorId && !m.is_admin) throw new Error("You can't remove your own admin access.");
  if (m.id && !m.is_admin) {
    const [others] = await sql<{ n: number }[]>`select count(*)::int as n from members where is_admin and active and id <> ${m.id}`;
    if (others.n === 0) throw new Error("There must be at least one admin.");
  }
  const vals = { email, name: m.name.trim(), phone: m.phone.trim(), is_resident: m.is_resident, is_admin: m.is_admin, rent: m.rent, upi_account_id: m.upi_account_id, active: m.active, joined_on: m.joined_on, left_on: m.active ? null : new Date().toISOString().slice(0, 10) };
  let id = m.id;
  if (id) {
    await sql`update members set ${sql(vals)} where id = ${id}`;
  } else {
    [{ id }] = await sql<{ id: string }[]>`insert into members ${sql(vals)} returning id`;
  }
  if (!m.active) await sql`delete from sessions where member_id = ${id!}`;
  await audit(actorId, m.id ? "update_member" : "add_member", "members", id!, { email, rent: m.rent, is_admin: m.is_admin, active: m.active });
  return id!;
}

export async function updateProfile(memberId: string, p: { name: string; phone: string; email_notifications: boolean }) {
  if (!p.name.trim()) throw new Error("Please enter your name.");
  await db()`update members set name = ${p.name.trim()}, phone = ${p.phone.trim()}, email_notifications = ${p.email_notifications} where id = ${memberId}`;
}

export async function upiAccounts(activeOnly = true) {
  return db()<UpiAccount[]>`select * from upi_accounts where ${!activeOnly} or active order by is_default desc, label`;
}

/** The account a member should pay into: their own assigned one, else the default. */
export async function payeeFor(memberId: string): Promise<UpiAccount | null> {
  const [a] = await db()<UpiAccount[]>`
    select u.* from upi_accounts u
     where u.active and (u.id = (select upi_account_id from members where id = ${memberId}) or u.is_default)
     order by (u.id = (select upi_account_id from members where id = ${memberId})) desc nulls last limit 1`;
  return a ?? null;
}

export async function saveUpiAccount(actorId: string, a: { id?: string; label: string; upi_id: string; payee_name: string; bank: string; is_default: boolean; active: boolean }) {
  if (!a.label.trim()) throw new Error("Please give the account a name.");
  if (!/^[\w.\-]{2,}@[a-z]{2,}$/i.test(a.upi_id.trim())) throw new Error("UPI ID should look like name@bank.");
  if (a.is_default && !a.active) throw new Error("The default account must be active.");
  const sql = db();
  await sql.begin(async (tx) => {
    if (a.is_default) await tx`update upi_accounts set is_default = false where is_default`;
    const vals = { label: a.label.trim(), upi_id: a.upi_id.trim(), payee_name: a.payee_name.trim(), bank: a.bank.trim(), is_default: a.is_default, active: a.active };
    if (a.id) await tx`update upi_accounts set ${tx(vals)} where id = ${a.id}`;
    else await tx`insert into upi_accounts ${tx(vals)}`;
  });
  await audit(actorId, "save_upi_account", "upi_accounts", a.id ?? null, { label: a.label, is_default: a.is_default });
}

export async function notificationsFor(memberId: string, limit = 50) {
  return db()<{ id: string; kind: string; title: string; body: string; url: string; read_at: string | null; created_at: Date }[]>`
    select id, kind, title, body, url, read_at, created_at from notifications where member_id = ${memberId} order by created_at desc limit ${limit}`;
}

export async function unreadCount(memberId: string): Promise<number> {
  const [r] = await db()<{ n: number }[]>`select count(*)::int as n from notifications where member_id = ${memberId} and read_at is null`;
  return r.n;
}

export async function markAllRead(memberId: string) {
  await db()`update notifications set read_at = now() where member_id = ${memberId} and read_at is null`;
}

export async function savePushSubscription(memberId: string, sub: { endpoint: string; keys: { p256dh: string; auth: string } }, userAgent: string) {
  await db()`insert into push_subscriptions (member_id, endpoint, p256dh, auth, user_agent)
             values (${memberId}, ${sub.endpoint}, ${sub.keys.p256dh}, ${sub.keys.auth}, ${userAgent})
             on conflict (endpoint) do update set member_id = excluded.member_id, p256dh = excluded.p256dh, auth = excluded.auth`;
}

/** The endpoint is a long secret address only that device knows, so it is enough to identify it. */
export async function removePushSubscription(endpoint: string) {
  await db()`delete from push_subscriptions where endpoint = ${endpoint}`;
}
