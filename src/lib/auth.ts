import "server-only";
import { createHash, randomInt } from "node:crypto";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { SignJWT, jwtVerify } from "jose";
import { db, ensureSchema } from "./db";
import { sessionSecret } from "./env";
import { sendMail } from "./mailer";
import { getSettings } from "./settings";

const COOKIE = "yoga_session";
const SESSION_DAYS = 180;
/** Remembers a proven email between the login code and the accounts team's approval. Gives access to nothing else. */
const SIGNUP_COOKIE = "yoga_signup";
const SIGNUP_DAYS = 30;

export type User = {
  id: string;
  email: string;
  name: string;
  phone: string;
  is_resident: boolean;
  is_admin: boolean;
  is_service_manager: boolean;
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

/**
 * Anyone can sign up, so codes also go to emails we don't know. These limits stop a stranger from using
 * the app to flood someone's inbox or use up Gmail's daily quota. Members have no limit.
 */
async function newcomerLimit(email: string): Promise<string | null> {
  const [r] = await db()<{ mine: number; everyone: number }[]>`
    select count(*) filter (where email = ${email} and created_at > now() - interval '1 hour')::int as mine, count(*)::int as everyone
      from login_codes c where created_at > now() - interval '1 day'
       and not exists (select 1 from members m where m.email = c.email and m.active)`;
  if (r.mine >= 5) return "Too many codes for this email. Please try again in an hour.";
  if (r.everyone >= 60) return "Too many new sign-ups today. Please try again tomorrow, or ask the accounts team to add you.";
  return null;
}

/** Emails a 6-digit code, to log in or to start signing up. */
export async function requestLoginCode(emailRaw: string): Promise<{ ok: true } | { ok: false; error: string }> {
  await ensureSchema();
  const email = normalizeEmail(emailRaw);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { ok: false, error: "Please enter a valid email address." };
  const sql = db();
  const [m] = await sql<{ id: string }[]>`select id from members where email = ${email} and active`;
  if (!m) {
    const limited = await newcomerLimit(email);
    if (limited) return { ok: false, error: limited };
  }
  const code = String(randomInt(100000, 1000000));
  const [row] = await sql<{ id: string }[]>`
    insert into login_codes (email, code_hash, expires_at) values (${email}, ${hashCode(email, code)}, now() + interval '10 minutes') returning id`;
  const s = await getSettings();
  try {
    await sendMail(email, `${s.community_name} Accounts login code: ${code}`,
      `Your login code is ${code}. It is valid for 10 minutes.\n\nIf you didn't ask for this, you can ignore this email.`);
  } catch (e) {
    console.error("login code email failed", e);
    await sql`delete from login_codes where id = ${row.id}`;
    return { ok: false, error: "We couldn't send the email right now. Please tell the accounts team." };
  }
  return { ok: true };
}

/** Checks the code. Members are logged in; anyone else can go on to sign up. */
export async function verifyLoginCode(emailRaw: string, codeRaw: string): Promise<{ ok: true; member: boolean } | { ok: false; error: string }> {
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
  if (!m) {
    const jwt = await new SignJWT({ signup: email }).setProtectedHeader({ alg: "HS256" }).setExpirationTime(`${SIGNUP_DAYS}d`).sign(secret());
    (await cookies()).set(SIGNUP_COOKIE, jwt, cookieOptions(SIGNUP_DAYS));
    return { ok: true, member: false };
  }
  await startSession(m.id);
  return { ok: true, member: true };
}

function cookieOptions(days: number) {
  return { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, path: "/", maxAge: days * 86400 };
}

async function startSession(memberId: string): Promise<void> {
  const sql = db();
  const ua = (await headers()).get("user-agent") ?? "";
  const [session] = await sql<{ id: string }[]>`
    insert into sessions (member_id, expires_at, user_agent) values (${memberId}, now() + ${SESSION_DAYS + " days"}::interval, ${ua.slice(0, 300)})
    returning id`;
  const jwt = await new SignJWT({ sid: session.id }).setProtectedHeader({ alg: "HS256" })
    .setExpirationTime(`${SESSION_DAYS}d`).sign(secret());
  const jar = await cookies();
  jar.set(COOKIE, jwt, cookieOptions(SESSION_DAYS));
  jar.delete(SIGNUP_COOKIE);
}

/** The email this browser has proven while signing up, if any. */
export async function signupEmail(): Promise<string | null> {
  const token = (await cookies()).get(SIGNUP_COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    return typeof payload.signup === "string" ? payload.signup : null;
  } catch {
    return null;
  }
}

/** After approval: logs in the person who signed up in this browser, without another code. */
export async function finishSignup(): Promise<boolean> {
  const email = await signupEmail();
  if (!email) return false;
  const [m] = await db()<{ id: string }[]>`select id from members where email = ${email} and active`;
  if (!m) return false;
  await startSession(m.id);
  return true;
}

export async function forgetSignup(): Promise<void> {
  (await cookies()).delete(SIGNUP_COOKIE);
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

/** Looked up once per request, even though the layout and the page both ask. */
export const currentUser = cache(async (): Promise<User | null> => {
  const sid = await sessionId();
  if (!sid) return null;
  await ensureSchema(); // people stay logged in across deploys, and this reads columns a new version may have added
  const [u] = await db()<User[]>`
    select m.id, m.email, m.name, m.phone, m.is_resident, m.is_admin, m.is_service_manager, m.email_notifications
      from sessions s join members m on m.id = s.member_id
     where s.id = ${sid} and s.expires_at > now() and m.active`;
  return u ?? null;
});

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

/** Plans services. Admins can too; service managers see no rent or payments. */
export const managesServices = (u: User) => u.is_admin || u.is_service_manager;

export async function requireServiceManager(): Promise<User> {
  const u = await requireUser();
  if (!managesServices(u)) redirect("/services");
  return u;
}

export async function logout(): Promise<void> {
  const sid = await sessionId();
  if (sid) await db()`delete from sessions where id = ${sid}`;
  (await cookies()).delete(COOKIE);
}
