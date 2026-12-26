import { after } from "next/server";
import { db } from "../db";
import { appUrl } from "../env";
import { mailAddress, sendMail } from "../mailer";
import { buildInvite, type InviteEvent } from "../domain/ics";
import { niceDay, niceTime } from "../dates";

type Tx = ReturnType<typeof db> | import("postgres").TransactionSql;
export type InviteSlot = { id: string; title: string; on_date: string; start_time: string | null; starts_at: Date; ends_at: Date };

/**
 * Services reach Google Calendar as emailed invitations, so nobody has to connect their Google account.
 * Changes are queued here and sent in the background; the scheduled check sends whatever is left over.
 */
export async function queueInvite(tx: Tx, slot: InviteSlot, memberId: string, method: "REQUEST" | "CANCEL") {
  // Anything still waiting for this person and turn is out of date now.
  await tx`delete from service_invites where slot_id = ${slot.id} and member_id = ${memberId} and sent_at is null and claimed_at is null`;
  const [last] = await tx<{ method: string; n: number }[]>`
    select method, (select count(*)::int from service_invites where slot_id = ${slot.id} and member_id = ${memberId}) as n
      from service_invites where slot_id = ${slot.id} and member_id = ${memberId} order by seq desc limit 1`;
  if (method === "CANCEL" && last?.method !== "REQUEST") return; // they never got one
  await tx`
    insert into service_invites (slot_id, member_id, method, seq, title, on_date, timed, starts_at, ends_at)
    select ${slot.id}, m.id, ${method}, ${last ? last.n : 0}, ${slot.title}, ${slot.on_date}, ${slot.start_time !== null}, ${slot.starts_at}, ${slot.ends_at}
      from members m where m.id = ${memberId} and (m.service_calendar or ${method === "CANCEL"})`;
}

type Waiting = InviteEvent & { id: string; email: string; member_id: string };

export async function sendInvites(limit = 60): Promise<number> {
  const sql = db();
  await sql`delete from service_invites where sent_at is null and ends_at < now()`;
  const rows = await sql<Waiting[]>`
    with mine as (
      update service_invites set claimed_at = now(), attempts = attempts + 1
       where id in (select id from service_invites
                     where sent_at is null and attempts < 3 and (claimed_at is null or claimed_at < now() - interval '5 minutes')
                     order by created_at limit ${limit} for update skip locked)
      returning *)
    select mine.id, mine.slot_id, mine.member_id, mine.method, mine.seq, mine.title, mine.on_date, mine.timed, mine.starts_at, mine.ends_at, m.email, m.name
      from mine join members m on m.id = mine.member_id order by mine.created_at`;
  let sent = 0;
  const organizer = mailAddress();
  const next = async () => {
    for (let r = rows.shift(); r; r = rows.shift()) {
      try {
        const start = r.timed ? niceTime(istTime(r.starts_at)) : "time to be decided";
        const gone = r.method === "CANCEL";
        const text = gone
          ? `You no longer have this service: ${r.title}, ${niceDay(r.on_date)}, ${start}.`
          : `Hare Krishna ${r.name.split(" ")[0]},\n\nYour service: ${r.title}\n${niceDay(r.on_date)}, ${start}\n\nCan't make it? Tell everyone in the app: ${appUrl()}/services`;
        await sendMail(r.email, `${gone ? "Cancelled: " : "Service: "}${r.title}, ${niceDay(r.on_date)}`, text, {
          method: r.method, content: buildInvite(r, { organizer, url: `${appUrl()}/services`, now: new Date() }),
        });
        await sql`update service_invites set sent_at = now() where id = ${r.id}`;
        sent++;
      } catch (e) {
        console.error("calendar invite failed", e);
      }
    }
  };
  await Promise.all([next(), next(), next()]);
  return sent;
}

/** After the reply has gone out, so nobody waits for the mail server. */
export async function sendInvitesSoon() {
  const run = async () => { await sendInvites().catch((e) => console.error(e)); };
  try { after(run); } catch { await run(); }
}

function istTime(d: Date): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" }).format(d);
}
