"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { shortStayAction, withdrawShortStayAction } from "@/app/actions";
import { cycleName } from "@/lib/dates";
import { rentForStay, SHORT_STAY_DAYS, type ShortStayRents } from "@/lib/domain/short-stay";
import { inr } from "@/lib/money";
import type { ShortStay } from "@/lib/services/rent-requests";
import { ActionForm, Submit } from "./forms";
import { Sheet, haptic } from "./fx";
import { Field, inputCls } from "./ui";

const box = "mt-4 rounded-3xl border border-white/80 bg-white/85 p-4 text-sm shadow-[0_2px_12px_-4px_rgb(28_39_64/0.12)]";

/** Lets a resident who was away ask for the lower rent, and shows where their request stands. */
export function ShortStayCard({ stay, rents }: { stay: ShortStay; rents: ShortStayRents }) {
  const [open, setOpen] = useState(false);
  const [days, setDays] = useState("");
  const router = useRouter();
  const { request, rent } = stay;
  const month = cycleName(stay.stay_month);

  if (request?.status === "pending") {
    return (
      <div className={`${box} flex items-center gap-3`}>
        <div className="min-w-0 flex-1">
          <p className="font-medium text-stone-800">You asked for {inr(request.new_amount)} rent</p>
          <p className="text-xs text-stone-500">{request.days_stayed} {request.days_stayed === 1 ? "day" : "days"} in {month}. Waiting for the accounts team.</p>
        </div>
        <form action={withdrawShortStayAction}>
          <input type="hidden" name="id" value={request.id} />
          <button className="px-1 py-2 text-xs text-stone-500 underline">Cancel</button>
        </form>
      </div>
    );
  }
  // Nothing to offer: already reduced, or their own rent is already at or below the lower rents.
  if (request?.status === "approved" || rent <= Math.min(rents.short_stay_rent, rents.very_short_stay_rent)) return null;

  const n = /^\d{1,2}$/.test(days) && Number(days) <= 31 ? Number(days) : null;
  const next = n === null ? null : rentForStay(n, rents);
  return (
    <>
      <button type="button" onClick={() => { haptic(8); setOpen(true); }} className={`press ${box} flex w-full items-center gap-3 text-left`}>
        <span className="min-w-0 flex-1">
          {request?.status === "rejected" && <span className="mb-1 block text-xs text-red-700">Lower rent not approved{request.admin_note ? `: ${request.admin_note}` : ""}</span>}
          <span className="block font-medium text-stone-800">Stayed {SHORT_STAY_DAYS} days or less in {month}?</span>
          <span className="block text-xs text-stone-500">{request ? "Ask again" : "Ask for a lower rent"}</span>
        </span>
        <svg viewBox="0 0 24 24" className="h-5 w-5 text-stone-400" fill="none" stroke="currentColor" strokeWidth={2}><path d="M9 6l6 6-6 6" /></svg>
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Ask for a lower rent">
        <p className="mb-3 text-sm text-stone-600">Your {cycleName(stay.cycle)} rent changes once the accounts team approves. Anything you&apos;ve already paid still counts.</p>
        <ActionForm action={shortStayAction} reset={false} onDone={() => { setOpen(false); setDays(""); router.refresh(); }}>
          <input type="hidden" name="cycle" value={stay.cycle} />
          <Field label={`How many days did you stay in ${month}?`}>
            <input name="days" inputMode="numeric" required value={days} onChange={(e) => setDays(e.target.value.replace(/\D/g, "").slice(0, 2))} className={inputCls} />
          </Field>
          {n !== null && (
            <p className="rounded-xl bg-peacock-50 px-3 py-2 text-sm text-peacock-800">
              {next === null ? `The lower rent is for ${SHORT_STAY_DAYS} days or less, so your rent stays ${inr(rent)}.`
                : next >= rent ? `Your rent is already ${inr(rent)}, so there is nothing to reduce.`
                : <>Your rent would be <b>{inr(next)}</b> instead of {inr(rent)}.</>}
            </p>
          )}
          <Field label="Note (optional)"><input name="note" placeholder="e.g. went home from the 10th" className={inputCls} /></Field>
          <Submit className="w-full">Send request</Submit>
        </ActionForm>
      </Sheet>
    </>
  );
}
