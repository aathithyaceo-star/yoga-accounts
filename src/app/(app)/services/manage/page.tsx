import Link from "next/link";
import { requireServiceManager } from "@/lib/auth";
import { addDays, niceDay, todayIST, weekday, weekStart } from "@/lib/dates";
import { isAway } from "@/lib/domain/roster";
import { currentLeaves, leaveText } from "@/lib/services/covers";
import { helpers, listServices, slotsWhere, slotWhen, weekStatus } from "@/lib/services/roster";
import { ensureTicker } from "@/lib/services/service-jobs";
import { decideCoverAction, managerLeaveAction, planWeekAction, publishWeekAction } from "@/app/service-actions";
import { ActionForm, Submit } from "@/components/forms";
import { SheetButton } from "@/components/fx";
import { LeaveForm } from "@/components/leave-form";
import { Badge, Card, Empty } from "@/components/ui";
import { WeekGrid } from "@/components/week-grid";
import { forGrid } from "../grid";
import { ManageNav } from "./manage-nav";

export default async function ManagePlan({ searchParams }: PageProps<"/services/manage">) {
  await requireServiceManager();
  const today = todayIST(), current = weekStart(today), next = addDays(current, 7);
  const asked = (await searchParams).week;
  // At the weekend the next plan is what needs doing.
  const week = asked === current || asked === next ? asked : [0, 6].includes(weekday(today)) ? next : current;
  const [status, slots, people, leaves, services, waiting, problem] = await Promise.all([
    weekStatus(week), slotsWhere({ week }), helpers(week), currentLeaves(), listServices(), slotsWhere({ openOnly: true, upcoming: true }), ensureTicker(),
  ]);
  const days = Array.from({ length: 7 }, (_, i) => addDays(week, i));
  const grid = forGrid(slots);
  const empty = grid.filter((s) => !s.member_id && !s.over).length;
  const offers = waiting.filter((s) => s.cover_status === "pending");
  const noTime = services.filter((v) => !v.start_time);
  const people2 = people.map((p) => ({
    id: p.id, name: p.name, max: p.max, prefs: p.prefs, turns: slots.filter((s) => s.member_id === p.id).length,
    no: { ...Object.fromEntries(p.cannot.map((c) => [c, "doesn't do this service"])), ...Object.fromEntries(days.filter((d) => isAway(p, d)).map((d) => [d, "away"])) },
  }));
  const room = people2.reduce((t, p) => t + Math.max(0, p.max - p.turns), 0);

  return (
    <>
      <ManageNav current="/services/manage" sub="Plan the week, check it, then publish." />

      {offers.map((s) => (
        <Card key={s.id} className="mb-4 !border-saffron-200 !bg-saffron-50">
          <p className="text-sm"><b>{s.cover_by_name}</b> offers to cover <b>{s.service}</b>, {slotWhen(s)}, for {s.cover_from_name}.</p>
          <ActionForm action={decideCoverAction} className="mt-3 flex gap-2">
            <input type="hidden" name="cover" value={s.cover_id!} />
            <Submit name="decision" value="approve" className="flex-1">Approve</Submit><Submit variant="plain" name="decision" value="decline">Decline</Submit>
          </ActionForm>
        </Card>
      ))}

      <div className="mb-3 grid grid-cols-2 gap-2 rounded-2xl bg-stone-200/60 p-1 text-center text-sm">
        {[["This week", current], ["Next week", next]].map(([l, w]) => <Link key={w} href={`/services/manage?week=${w}`} className={`rounded-xl py-2 ${w === week ? "bg-white font-semibold text-peacock-800 shadow-sm" : "text-stone-600"}`}>{l}</Link>)}
      </div>

      <Card className="!bg-white" title={`${niceDay(days[0])} to ${niceDay(days[6])}`} action={status === "none" ? null : status === "draft" ? <Badge tone="amber">Not published</Badge> : <Badge tone="green">Published</Badge>}>
        {slots.length === 0 ? <Empty>{status === "none" ? "No plan for this week yet." : "Nothing left to plan this week."}</Empty> : (
          <>
            <p className="mb-3 text-sm text-stone-600">{empty ? <><b className="text-red-700">{empty} empty.</b> {room < empty ? "Everyone is close to their weekly limit. Pick someone by hand, or raise a limit under Residents." : "Tap one to pick someone."}</> : "Every service has someone. Tap a name to change it."}</p>
            <WeekGrid days={days} slots={grid} today={today} people={people2} />
          </>
        )}
        <div className="mt-4 space-y-2">
          {status === "draft" && slots.length > 0 && <ActionForm action={publishWeekAction}><input type="hidden" name="week" value={week} /><Submit className="w-full">Publish and tell everyone</Submit></ActionForm>}
          {(status !== "published" || empty > 0) && (
            <ActionForm action={planWeekAction}><input type="hidden" name="week" value={week} />
              <Submit variant={status === "none" ? "primary" : "plain"} className="w-full">{status === "none" ? "Make the plan" : status === "draft" ? "Plan again" : "Fill the empty ones"}</Submit></ActionForm>
          )}
          {status === "draft" && <p className="text-center text-xs text-stone-500">Planning again keeps the ones you chose by hand (marked •).</p>}
          {slots.length > 0 && <a href={`/api/export/services?week=${week}`} className="block text-center text-xs text-stone-500 underline">Download as a table (CSV)</a>}
        </div>
      </Card>

      {noTime.length > 0 && <p className="mt-3 rounded-2xl bg-amber-50 p-3 text-sm text-amber-900">No time set for {noTime.map((v) => v.name).join(", ")}. Until then their reminders go out in the morning. <Link href="/services/manage/list" className="font-semibold underline">Set times</Link></p>}
      {problem && <p className="mt-3 rounded-2xl bg-amber-50 p-3 text-sm text-amber-900">Reminders before each service aren&apos;t running. {problem}</p>}

      <Card title="Who's away" className="mt-4" action={<SheetButton label="Add" title="Someone is away"><LeaveForm action={managerLeaveAction} today={today} people={people.map((p) => ({ id: p.id, name: p.name }))} /></SheetButton>}>
        {leaves.length === 0 ? <Empty>Nobody.</Empty> : (
          <ul className="divide-y divide-stone-100 text-sm">
            {leaves.map((l) => (
              <li key={l.id} className="flex items-center justify-between gap-2 py-2">
                <span>{l.name}<span className="block text-xs text-stone-500">{leaveText(l)}{l.note ? ` · ${l.note}` : ""}</span></span>
                <ActionForm action={managerLeaveAction}><input type="hidden" name="end" value={l.id} /><Submit variant="plain" className="!px-3 !py-2 !text-xs">{l.from_date <= today ? "Is back" : "Remove"}</Submit></ActionForm>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
