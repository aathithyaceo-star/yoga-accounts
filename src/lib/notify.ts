import { db } from "./db";
import { appUrl } from "./env";
import { sendMail } from "./mailer";
import { pushToMember } from "./push";

export type Notice = { kind: string; title: string; body: string; url?: string; email?: boolean };

/**
 * Tells members something on every free channel: the in-app inbox, push to their phone,
 * and (when asked and they haven't opted out) email. Returns the channels used per member.
 */
export async function notify(memberIds: string[], n: Notice): Promise<Record<string, string[]>> {
  const sql = db();
  const out: Record<string, string[]> = {};
  const url = n.url ?? "/";
  for (const id of [...new Set(memberIds)]) {
    const [m] = await sql<{ email: string; email_notifications: boolean; active: boolean }[]>`
      select email, email_notifications, active from members where id = ${id}`;
    if (!m || !m.active) continue;
    const channels = ["app"];
    await sql`insert into notifications (member_id, kind, title, body, url) values (${id}, ${n.kind}, ${n.title}, ${n.body}, ${url})`;
    try {
      if ((await pushToMember(id, { title: n.title, body: n.body, url })) > 0) channels.push("push");
    } catch (e) { console.error(e); }
    if (n.email && m.email_notifications) {
      try {
        const base = appUrl();
        if (await sendMail(m.email, n.title, `${n.body}\n\n${base}${url}`)) channels.push("email");
      } catch (e) { console.error(e); channels.push("email failed"); }
    }
    out[id] = channels;
  }
  return out;
}

export async function admins(): Promise<string[]> {
  const rows = await db()<{ id: string }[]>`select id from members where is_admin and active`;
  return rows.map((r) => r.id);
}

export async function audit(actorId: string | null, action: string, entity: string, entityId: string | null, details: Record<string, unknown> = {}) {
  await db()`insert into audit_log (actor_id, action, entity, entity_id, details)
             values (${actorId}, ${action}, ${entity}, ${entityId}, ${db().json(details as never)})`;
}
