import "server-only";
import { createHash, randomInt } from "node:crypto";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { SignJWT, jwtVerify } from "jose";
import { db, ensureSchema } from "./db";
import { sessionSecret } from "./env";
import { sendMail } from "./mailer";
import { getSettings } from "./settings";

const COOKIE = "yoga_session";
const SESSION_DAYS = 180;

export type User = {
  id: string;
  email: string;
  name: string;
  phone: string;
  is_resident: boolean;
  is_admin: boolean;
  email_notifications: boolean;
};

function secret(): Uint8Array {
  const s = sessionSecret();
  if (s.length < 32) throw new Error("SESSION_SECRET must be at least 32 characters");
  return new TextEncoder().encode(s);
}

function hashCode(email: string, code: string): string {
  return createHash("sha256").update(`${sessionSecret()}:${email}:${code}`).digest("hex");
}

export function normalizeEmail(e: unknown): string {
  return String(e ?? "").trim().toLowerCase();
}

/** Emails a 6-digit code to a registered, active person. */
export async function requestLoginCode(emailRaw: string): Promise<{ ok: true } | { ok: false; error: string }> {
  await ensureSchema();
  const email = normalizeEmail(emailRaw);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { ok: false, error: "Please enter a valid email address." };
  const sql = db();
  const [m] = await sql<{ id: string }[]>`select id from members where email = ${email} and active`;
  if (!m) return { ok: false, error: "This email isn't registered. Please ask the accounts team to add you." };
  const [{ count }] = await sql<{ count: number }[]>`
    select count(*)::int as count from login_codes where email = ${email} and created_at > now() - interval '1 hour'`;
  if (count >= 8) return { ok: false, error: "Too many codes requested. Please try again in an hour." };
  const code = String(randomInt(100000, 1000000));
  const [row] = await sql<{ id: string }[]>`
    insert into login_codes (email, code_hash, expires_at) values (${email}, ${hashCode(email, code)}, now() + interval '10 minutes') returning id`;
  const s = await getSettings();
  try {
    await sendMail(email, `${s.community_name} Accounts login code: ${code}`,
      `Your login code is ${code}. It is valid for 10 minutes.\n\nIf you didn't ask for this, you can ignore this email.`);
  } catch (e) {
    console.error("login code email failed", e);
    await sql`delete from login_codes where id = ${row.id}`; // a failed send shouldn't count towards the limit
    return { ok: false, error: "We couldn't send the email right now. Please tell the accounts team." };
  }
  return { ok: true };
}

/** Checks the code and starts a session cookie. */
export async function verifyLoginCode(emailRaw: string, codeRaw: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const email = normalizeEmail(emailRaw);
  const code = String(codeRaw ?? "").trim();
  const sql = db();
  const [row] = await sql<{ id: string; code_hash: string; attempts: number; expired: boolean }[]>`
    select id, code_hash, attempts, expires_at < now() as expired from login_codes
     where email = ${email} and used_at is null order by created_at desc limit 1`;
  if (!row || row.expired) return { ok: false, error: "The code has expired. Please request a new one." };
  if (row.attempts >= 5) return { ok: false, error: "Too many wrong tries. Please request a new code." };
  if (row.code_hash !== hashCode(email, code)) {
    await sql`update login_codes set attempts = attempts + 1 where id = ${row.id}`;
    return { ok: false, error: "That code isn't right. Please check and try again." };
  }
  await sql`update login_codes set used_at = now() where id = ${row.id}`;
  const [m] = await sql<{ id: string }[]>`select id from members where email = ${email} and active`;
  if (!m) return { ok: false, error: "This account is not active." };
  const ua = (await headers()).get("user-agent") ?? "";
  const [session] = await sql<{ id: string }[]>`
    insert into sessions (member_id, expires_at, user_agent) values (${m.id}, now() + ${SESSION_DAYS + " days"}::interval, ${ua.slice(0, 300)})
    returning id`;
  const jwt = await new SignJWT({ sid: session.id }).setProtectedHeader({ alg: "HS256" })
    .setExpirationTime(`${SESSION_DAYS}d`).sign(secret());
  (await cookies()).set(COOKIE, jwt, {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: SESSION_DAYS * 86400,
  });
  return { ok: true };
}

async function sessionId(): Promise<string | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    return typeof payload.sid === "string" ? payload.sid : null;
  } catch {
    return null;
  }
}

export async function currentUser(): Promise<User | null> {
  const sid = await sessionId();
  if (!sid) return null;
  const [u] = await db()<User[]>`
    select m.id, m.email, m.name, m.phone, m.is_resident, m.is_admin, m.email_notifications
      from sessions s join members m on m.id = s.member_id
     where s.id = ${sid} and s.expires_at > now() and m.active`;
  return u ?? null;
}

export async function requireUser(): Promise<User> {
  const u = await currentUser();
  if (!u) redirect("/login");
  return u;
}

export async function requireAdmin(): Promise<User> {
  const u = await requireUser();
  if (!u.is_admin) redirect("/");
  return u;
}

export async function logout(): Promise<void> {
  const sid = await sessionId();
  if (sid) await db()`delete from sessions where id = ${sid}`;
  (await cookies()).delete(COOKIE);
}
