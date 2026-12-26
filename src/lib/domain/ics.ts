import { addDays } from "../dates";

export type InviteEvent = {
  slot_id: string; member_id: string; method: "REQUEST" | "CANCEL"; seq: number; title: string;
  on_date: string; timed: boolean; starts_at: Date; ends_at: Date; email: string; name: string;
};

const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/([;,])/g, "\\$1");
const param = (s: string) => `"${s.replace(/["\r\n]/g, "")}"`;
const utc = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");

/** Lines may be at most 75 bytes; longer ones continue on the next line after a space. */
function fold(line: string): string {
  const out: string[] = [];
  let cur = "", size = 0;
  for (const ch of line) {
    const n = Buffer.byteLength(ch);
    if (size + n > 74) { out.push(cur); cur = " "; size = 1; }
    cur += ch; size += n;
  }
  return [...out, cur].join("\r\n");
}

/** A calendar invitation (or its cancellation) for one person and one turn, as an .ics file. */
export function buildInvite(e: InviteEvent, o: { organizer: string; url: string; now: Date }): string {
  const day = (d: string) => d.replace(/-/g, "");
  return [
    "BEGIN:VCALENDAR", "PRODID:-//YOGA Accounts//Services//EN", "VERSION:2.0", "CALSCALE:GREGORIAN", `METHOD:${e.method}`,
    "BEGIN:VEVENT",
    `UID:${e.slot_id}-${e.member_id}@yoga-services`,
    `SEQUENCE:${e.seq}`,
    `DTSTAMP:${utc(o.now)}`,
    ...(e.timed ? [`DTSTART:${utc(e.starts_at)}`, `DTEND:${utc(e.ends_at)}`]
      : [`DTSTART;VALUE=DATE:${day(e.on_date)}`, `DTEND;VALUE=DATE:${day(addDays(e.on_date, 1))}`]),
    `SUMMARY:${esc(e.title)}`,
    `DESCRIPTION:${esc(`Your service this week. Can't make it? Open ${o.url}`)}`,
    `ORGANIZER;CN="YOGA Services":mailto:${o.organizer}`,
    `ATTENDEE;CUTYPE=INDIVIDUAL;ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=TRUE;CN=${param(e.name)}:mailto:${e.email}`,
    `STATUS:${e.method === "CANCEL" ? "CANCELLED" : "CONFIRMED"}`,
    "TRANSP:OPAQUE",
    ...(e.method === "REQUEST" && e.timed ? ["BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:Reminder", "TRIGGER:-PT30M", "END:VALARM"] : []),
    "END:VEVENT", "END:VCALENDAR", "",
  ].map(fold).join("\r\n");
}
