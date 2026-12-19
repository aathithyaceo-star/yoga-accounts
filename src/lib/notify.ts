import { after } from "next/server";
import { db } from "./db";
import { appUrl } from "./env";
import { sendMail } from "./mailer";
import { pushToMember } from "./push";

export type Notice = { kind: string; title: string; body: string; url?: string; email?: boolean };

type Target = { id: string; email: string; email_notifications: boolean };

/** Writes the in-app inbox entries (one query each) and returns who should also get push/email. */
async function record(memberIds: string[], n: Notice): Promise<Target[]> {
  const ids = [...new Set(memberIds)].filter(Boolean);
  if (!ids.length) return [];
  const sql = db();
  const targets = await sql<Target[]>`select id, email, email_notifications from members where id in ${sql(ids)} and active`;
  if (!targets.length) return [];
  const url = n.url ?? "/";
  const rows = targets.map((t) => ({ member_id: t.id, kind: n.kind, title: n.title, body: n.body, url }));
  await sql`insert into notifications ${sql(rows, "member_id", "kind", "title", "body", "url")}`;
  return targets;
}

/** Push to their phone and (when asked and they haven't opted out) email, at the same time. */
async function deliver(t: Target, n: Notice): Promise<string[]> {
  const url = n.url ?? "/";
  const push = pushToMember(t.id, { title: n.title, body: n.body, url })
    .then((count) => (count > 0 ? ["push"] : []))
    .catch((e) => { console.error(e); return []; });
  const email = n.email && t.email_notifications
    ? sendMail(t.email, n.title, `${n.body}\n\n${appUrl()}${url}`)
        .then((sent) => (sent ? ["email"] : []))
        .catch((e) => { console.error(e); return ["email failed"]; })
    : Promise.resolve([] as string[]);
  const [a, b] = await Promise.all([push, email]);
  return [...a, ...b];
}

/**
 * Tells members something on every free channel: the in-app inbox, push to their phone,
 * and (when asked and they haven't opted out) email. Waits for every channel and returns
 * the channels used per member. Used by the daily job, which logs them.
 */
export async function notify(memberIds: string[], n: Notice): Promise<Record<string, string[]>> {
  const targets = await record(memberIds, n);
  const out: Record<string, string[]> = {};
  await Promise.all(targets.map(async (t) => { out[t.id] = ["app", ...(await deliver(t, n))]; }));
  return out;
}

/**
 * For things a person is waiting on (saving a payment, approving a claim ...): the in-app entry is
 * written now, and push and email go out after the response is sent, so a slow mail server or
 * phone-push service never leaves the person staring at "Please wait…".
 */
export async function notifySoon(memberIds: string[], n: Notice): Promise<void> {
  const targets = await record(memberIds, n);
  if (!targets.length) return;
  const send = async () => { await Promise.all(targets.map((t) => deliver(t, n))); };
  try {
    after(send);
  } catch {
    await send(); // outside a request (tests, scripts): just send now
  }
}

export async function admins(): Promise<string[]> {
  const rows = await db()<{ id: string }[]>`select id from members where is_admin and active`;
  return rows.map((r) => r.id);
}

export async function audit(actorId: string | null, action: string, entity: string, entityId: string | null, details: Record<string, unknown> = {}) {
  await db()`insert into audit_log (actor_id, action, entity, entity_id, details)
             values (${actorId}, ${action}, ${entity}, ${entityId}, ${db().json(details as never)})`;
}
