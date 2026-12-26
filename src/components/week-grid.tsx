"use client";

import { useCallback, useState } from "react";
import { useFormStatus } from "react-dom";
import { assignAction } from "@/app/service-actions";
import { ActionForm } from "./forms";
import { Avatar, haptic, Sheet, SheetClose } from "./fx";
import { niceDay, niceTime } from "@/lib/dates";
import { createPortal } from "react-dom";

export type GridSlot = { id: string; service_id: string; service: string; on_date: string; start_time: string | null; member_id: string | null; member: string | null; pinned: boolean; over: boolean; offered: string | null };
export type GridPerson = { id: string; name: string; max: number; turns: number; no: Record<string, string>; prefs: string[] };

const first = (n: string) => n.split(" ")[0];

/** The week as a table: services down, days across. With `people`, tapping a name changes it. */
export function WeekGrid({ days, slots, me, today, people }: { days: string[]; slots: GridSlot[]; me?: string; today: string; people?: GridPerson[] }) {
  const [picked, setPicked] = useState<string | null>(null);
  const close = useCallback(() => setPicked(null), []);
  const rows = [...new Map(slots.map((s) => [s.service_id, s])).values()].sort((a, b) => (a.start_time ?? "99").localeCompare(b.start_time ?? "99"));
  const slot = slots.find((s) => s.id === picked);
  return (
    <div className="-mx-4 overflow-x-auto px-4">
      <table className="border-separate border-spacing-0 text-xs">
        <thead>
          <tr>
            <th className="sticky left-0 z-10 bg-white pr-2" />
            {days.map((d) => <th key={d} className={`min-w-[78px] whitespace-nowrap px-1 pb-2 text-left font-semibold ${d === today ? "text-saffron-700" : "text-stone-500"}`}>{niceDay(d).replace(/ \w+$/, "")}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.service_id} className="align-top">
              <th scope="row" className="sticky left-0 z-10 w-[104px] min-w-[104px] border-t border-stone-100 bg-white py-1.5 pr-2 text-left font-medium text-stone-800">
                {r.service}<span className="block font-normal text-stone-500">{r.start_time ? niceTime(r.start_time) : "No time set"}</span>
              </th>
              {days.map((d) => (
                <td key={d} className="border-t border-stone-100 px-0.5 py-1.5">
                  {slots.filter((s) => s.service_id === r.service_id && s.on_date === d).map((s) => {
                    const cls = `mb-1 block w-full truncate rounded-lg px-2 py-1.5 text-left ${s.over ? "text-stone-400" : !s.member ? "border border-dashed border-red-300 bg-red-50 text-red-700" : s.member_id === me ? "bg-saffron-100 font-semibold text-saffron-800" : "bg-peacock-50 text-peacock-800"}`;
                    const text = <>{s.member ? first(s.member) : s.offered ? "Offered" : "Empty"}{people && s.pinned && s.member ? " •" : ""}</>;
                    return people && !s.over
                      ? <button key={s.id} type="button" onClick={() => { haptic(8); setPicked(s.id); }} className={`press ${cls}`} aria-label={`${s.service}, ${niceDay(d)}: ${s.member ?? "empty"}. Change`}>{text}</button>
                      : <span key={s.id} className={cls}>{text}</span>;
                  })}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {people && slot && createPortal(
        <Sheet open onClose={close} title={slot.service}>
          <SheetClose.Provider value={close}>
            <p className="mb-3 text-sm text-stone-600">{niceDay(slot.on_date)}{slot.start_time ? `, ${niceTime(slot.start_time)}` : ""}. Who should do it?</p>
            <ActionForm action={assignAction} className="space-y-1">
              <input type="hidden" name="slot" value={slot.id} />
              {slot.member_id && <Choice id="" name="Nobody" sub="Leave it empty" current={false} />}
              {[...people].sort((a, b) => Number(Boolean(why(a, slot))) - Number(Boolean(why(b, slot))) || a.turns / Math.max(1, a.max) - b.turns / Math.max(1, b.max)).map((p) => (
                <Choice key={p.id} id={p.id} name={p.name} current={p.id === slot.member_id} warn={Boolean(why(p, slot)) || p.turns >= p.max}
                  sub={[why(p, slot), `${p.turns} of ${p.max} this week`, p.prefs.includes(slot.service_id) && "likes this"].filter(Boolean).join(" · ")} />
              ))}
            </ActionForm>
          </SheetClose.Provider>
        </Sheet>, document.body)}
    </div>
  );
}

const why = (p: GridPerson, s: GridSlot) => p.no[s.service_id] ?? p.no[s.on_date];

function Choice({ id, name, sub, current, warn = false }: { id: string; name: string; sub: string; current: boolean; warn?: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" name="member" value={id} disabled={pending || current} className={`press flex w-full items-center gap-3 rounded-2xl px-3 py-2 text-left text-sm disabled:opacity-60 ${current ? "bg-peacock-50" : "bg-white"}`}>
      {id ? <Avatar name={name} size={32} /> : <span className="flex h-8 w-8 items-center justify-center rounded-full bg-stone-100 text-stone-500">–</span>}
      <span className="min-w-0 flex-1"><span className="block truncate font-medium">{name}{current ? " (now)" : ""}</span><span className={`block text-xs ${warn ? "text-amber-700" : "text-stone-500"}`}>{sub}</span></span>
    </button>
  );
}
