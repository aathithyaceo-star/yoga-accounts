import Link from "next/link";
import { managesServices, requireUser } from "@/lib/auth";
import { addDays, niceDate, niceDay, niceTime, todayIST, weekStart } from "@/lib/dates";
import { getSettings } from "@/lib/settings";
import { mailAddress } from "@/lib/mailer";
import { creditHistory, currentLeaves, leaveText } from "@/lib/services/covers";
import { helpers, listServices, slotsWhere, slotWhen, weekStatus, whyNot, type Slot } from "@/lib/services/roster";
import { db } from "@/lib/db";
import { addLeaveAction, cantDoItAction, endLeaveAction, preferencesAction, takeCoverAction } from "@/app/service-actions";
import { ActionForm, Submit } from "@/components/forms";
import { SheetButton } from "@/components/fx";
import { LeaveForm } from "@/components/leave-form";
import { Badge, Card, Empty, Field, PageTitle, inputCls } from "@/components/ui";
import { WeekGrid } from "@/components/week-grid";
import { forGrid } from "./grid";

const small = "rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-stone-700";

export default async function ServicesPage() {
  const user = await requireUser();
  const today = todayIST(), week = weekStart(today), next = addDays(week, 7);
  const [upcoming, thisWeek, nextWeek, nextStatus, services, people, leaves, credits, s, [me]] = await Promise.all([
    slotsWhere({ upcoming: true }), slotsWhere({ week }), slotsWhere({ week: next }), weekStatus(next), listServices(), helpers(), currentLeaves(user.id), creditHistory(user.id, 20), getSettings(),
    db()<{ calendar: boolean }[]>`select service_calendar as calendar from members where id = ${user.id}`,
  ]);
  const mine = upcoming.filter((x) => x.member_id === user.id);
  const helper = people.find((p) => p.id === user.id);
  const busy = (x: Slot) => mine.some((y) => y.on_date === x.on_date && (y.service_id === x.service_id || (x.start_time && y.start_time && y.starts_at < x.ends_at && x.starts_at < y.ends_at)));
  const open = upcoming.filter((x) => x.cover_id && helper && (x.cover_status === "open" ? x.cover_from === user.id || (!whyNot(helper, x) && !busy(x)) : x.cover_by === user.id));
  const weeks = [["This week", week, thisWeek.filter((x) => x.published)], ["Next week", next, nextStatus === "published" ? nextWeek : []]] as const;
  const can = helper ? services.filter((v) => !helper.cannot.includes(v.id)) : [];
  // Google doesn't add invitations someone sends to themselves, so the person who owns the app's Gmail gets a link.
  const ownMail = user.email === mailAddress();

  return (
    <>
      <div className="flex items-start justify-between gap-3">
        <PageTitle sub="Who does what this week.">Services</PageTitle>
        {managesServices(user) && <Link href="/services/manage" className="press mt-1 shrink-0 rounded-2xl bg-peacock-800 px-4 py-2.5 text-sm font-semibold text-white">Manage</Link>}
      </div>

      {open.length > 0 && (
        <Card title="Someone is needed" className="mb-4 !border-saffron-200 !bg-saffron-50">
          <ul className="space-y-3">
            {open.map((x) => {
              const own = x.cover_from === user.id;
              return (
                <li key={x.id} className="text-sm">
                  <p className="font-semibold text-stone-900">{x.service}</p>
                  <p className="text-stone-600">{slotWhen(x)}</p>
                  <p className="mb-2 text-xs text-stone-500">
                    {x.cover_status === "pending" ? "You offered to do this. Waiting for a manager." : own ? "You said you can't make it. Nobody has taken it yet." : `${x.cover_from_name} can't make it.`}
                  </p>
                  {x.cover_status === "open" && (
                    <ActionForm action={takeCoverAction}>
                      <input type="hidden" name="cover" value={x.cover_id!} />
                      <Submit variant={own ? "plain" : "primary"} className="w-full">{own ? "I can do it after all" : `I'll do it${x.cover_credits ? ` · get ${x.cover_credits} credit${x.cover_credits === 1 ? "" : "s"}` : ""}`}</Submit>
                    </ActionForm>
                  )}
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      {helper && (
        <Card title="Your services">
          {mine.length === 0 ? <Empty>Nothing planned for you right now.</Empty> : (
            <ul className="divide-y divide-stone-100">
              {mine.map((x) => (
                <li key={x.id} className="flex items-center gap-3 py-2.5 text-sm">
                  <span className="flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-2xl bg-peacock-50 text-peacock-800"><span className="text-[10px] uppercase leading-none">{niceDay(x.on_date).slice(0, 3)}</span><span className="text-base font-bold leading-tight">{Number(x.on_date.slice(8))}</span></span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{x.service}</span>
                    <span className="block text-xs text-stone-500">{x.on_date === today ? "Today" : x.on_date === addDays(today, 1) ? "Tomorrow" : niceDay(x.on_date)}{x.start_time ? `, ${niceTime(x.start_time)}` : ", time not set"}
                      {ownMail && <> · <a className="underline" target="_blank" rel="noreferrer" href={calendarLink(x)}>Add to calendar</a></>}</span>
                  </span>
                  <SheetButton label="I can't" title="Can't do it?">
                    <p className="mb-3 text-sm text-stone-600">{x.service}, {slotWhen(x)}. Everyone who can do it will be asked to cover.</p>
                    <ActionForm action={cantDoItAction}>
                      <input type="hidden" name="slot" value={x.id} />
                      <Field label="Reason (optional)" hint="Only the managers see this."><input name="reason" maxLength={300} className={inputCls} /></Field>
                      <Submit className="w-full">Ask others to cover</Submit>
                    </ActionForm>
                  </SheetButton>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-2 text-xs text-stone-500">You get a reminder {s.service_remind_minutes} minutes before.{me?.calendar && !ownMail ? " Each service is also sent to your Google Calendar." : ""}</p>
        </Card>
      )}

      {helper && (
        <Card title="Going away?" className="mt-4" action={<SheetButton label="Add days away" title="Going away" className={small}><LeaveForm action={addLeaveAction} today={today} /></SheetButton>}>
          {leaves.length === 0 ? <p className="text-sm text-stone-600">Tell us, and you won&apos;t get services on those days.</p> : (
            <ul className="space-y-2 text-sm">
              {leaves.map((l) => (
                <li key={l.id} className="flex items-center justify-between gap-2">
                  <span>{leaveText(l)}{l.note && <span className="block text-xs text-stone-500">{l.note}</span>}</span>
                  <ActionForm action={endLeaveAction}><input type="hidden" name="id" value={l.id} /><Submit variant="plain" className="!px-3 !py-2 !text-xs">{l.from_date <= today ? "I'm back" : "Cancel"}</Submit></ActionForm>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      {weeks.map(([label, start, slots]) => slots.length > 0 && (
        <Card key={label} title={label} className="mt-4 !bg-white">
          <WeekGrid days={Array.from({ length: 7 }, (_, i) => addDays(start, i))} slots={forGrid(slots)} me={user.id} today={today} />
        </Card>
      ))}

      {helper && (
        <Card title="Your choices" className="mt-4">
          <p className="mb-3 text-sm text-stone-600">Your top three are given to you when possible. You do at most {helper.max} {helper.max === 1 ? "service" : "services"} a week.</p>
          <ActionForm action={preferencesAction} reset={false}>
            {[0, 1, 2].map((i) => (
              <Field key={i} label={["First choice", "Second choice", "Third choice"][i]}>
                <select name={`pref${i + 1}`} defaultValue={helper.prefs[i] ?? ""} className={inputCls}><option value="">No preference</option>{can.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select>
              </Field>
            ))}
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="calendar" defaultChecked={me?.calendar} /> Send my services to Google Calendar</label>
            <Submit variant="plain" className="w-full">Save</Submit>
          </ActionForm>
        </Card>
      )}

      {helper && (
        <Card title="Your credits" className="mt-4" action={<Badge tone="amber">{helper.credits}</Badge>}>
          {credits.length === 0 ? <p className="text-sm text-stone-600">Cover for someone who can&apos;t make it and you earn credits.</p> : (
            <ul className="divide-y divide-stone-100 text-sm">
              {credits.map((c) => <li key={c.id} className="flex justify-between gap-3 py-2"><span>{c.reason}<span className="block text-xs text-stone-500">{niceDate(todayIST(c.created_at))}</span></span><b className={c.amount > 0 ? "text-emerald-700" : ""}>{c.amount > 0 ? "+" : "−"}{Math.abs(c.amount)}</b></li>)}
            </ul>
          )}
        </Card>
      )}
      {!helper && weeks.every((w) => !w[2].length) && <Empty>No plan has been published yet.</Empty>}
    </>
  );
}

function calendarLink(x: Slot): string {
  const utc = (d: Date) => d.toISOString().replace(/[-:]|\.\d+/g, "");
  const dates = x.start_time ? `${utc(x.starts_at)}/${utc(x.ends_at)}` : `${x.on_date}/${addDays(x.on_date, 1)}`.replace(/-/g, "");
  return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(x.service)}&dates=${dates}`;
}
