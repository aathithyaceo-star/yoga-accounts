"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { promiseAction, reportPaymentAction } from "@/app/actions";
import { ActionForm, CopyButton, PhotoInput, Submit } from "@/components/forms";
import { CountUp, Sheet, haptic, petalShower } from "@/components/fx";
import { Field, inputCls } from "@/components/ui";
import { addDays } from "@/lib/dates";
import { upiAppLinks, upiLink, type UpiPayee } from "@/lib/upi";

type Payee = UpiPayee & { id: string; label: string };

export function PayFlow({ due, payee, note, today, qrSvg, promiseDate, dueDay }: { due: number; payee: Payee | null; note: string; today: string; qrSvg: string; promiseDate: string | null; dueDay: number }) {
  const router = useRouter();
  const [amount, setAmount] = useState(due > 0 ? due : 0);
  const [custom, setCustom] = useState(false);
  const [sheet, setSheet] = useState<null | "confirm" | "cash" | "later" | "qr">(null);
  const [ios, setIos] = useState(false);

  useEffect(() => {
    setIos(/iphone|ipad|ipod/i.test(navigator.userAgent));
    if (new URLSearchParams(location.search).get("later")) setSheet("later");
    // Coming back from the UPI app: ask straight away whether it went through.
    const onBack = () => {
      if (document.visibilityState !== "visible") return;
      const t = Number(sessionStorage.getItem("upi_launch") || 0);
      if (t && Date.now() - t < 30 * 60_000) { sessionStorage.removeItem("upi_launch"); setSheet("confirm"); haptic(20); }
    };
    document.addEventListener("visibilitychange", onBack);
    return () => document.removeEventListener("visibilitychange", onBack);
  }, []);

  const launched = () => { sessionStorage.setItem("upi_launch", String(Date.now())); haptic(15); };
  const done = () => { setSheet(null); petalShower(); router.refresh(); };
  const half = Math.round(due / 2);
  const chips = due > 0 ? [{ label: "Full", v: due }, ...(due > 2000 ? [{ label: "Half", v: half }] : [])] : [];
  const nextDue = (() => { const d = Number(today.slice(8, 10)); const base = d <= dueDay ? today.slice(0, 8) : addDays(today.slice(0, 8) + "28", 4).slice(0, 8); return base + String(dueDay).padStart(2, "0"); })();
  const dateChips = [{ l: "Tomorrow", v: addDays(today, 1) }, { l: "In 3 days", v: addDays(today, 3) }, { l: "In a week", v: addDays(today, 7) }, ...(nextDue > today ? [{ l: `On the ${dueDay}${dueDay === 1 ? "st" : dueDay === 2 ? "nd" : dueDay === 3 ? "rd" : "th"}`, v: nextDue }] : [])];
  const [laterDate, setLaterDate] = useState(promiseDate ?? addDays(today, 3));

  return (
    <>
      {/* Amount */}
      <section className="animate-rise relative overflow-hidden rounded-[28px] bg-gradient-to-br from-peacock-900 via-peacock-800 to-peacock-700 p-6 text-white shadow-xl">
        <div className="animate-glow absolute -right-16 -top-16 h-56 w-56 rounded-full bg-saffron-500/40 blur-3xl" />
        <div className="animate-glow absolute -bottom-20 -left-10 h-48 w-48 rounded-full bg-lotus-400/25 blur-3xl" />
        <p className="relative text-sm text-peacock-100">You&apos;re paying</p>
        {custom ? (
          <div className="relative mt-1 flex items-baseline gap-1 border-b border-white/30 pb-1">
            <span className="text-3xl font-bold">₹</span>
            <input autoFocus inputMode="decimal" value={amount || ""} onChange={(e) => setAmount(Number(e.target.value.replace(/[^\d.]/g, "")) || 0)}
              className="w-full bg-transparent text-5xl font-bold tracking-tight outline-none placeholder:text-white/40" placeholder="0" />
          </div>
        ) : (
          <p className="relative mt-1 text-5xl font-bold tracking-tight"><CountUp value={amount} /></p>
        )}
        <div className="relative mt-4 flex flex-wrap gap-2">
          {chips.map((c) => (
            <button key={c.label} onClick={() => { setAmount(c.v); setCustom(false); haptic(8); }}
              className={`press rounded-full px-3.5 py-1.5 text-sm ${!custom && amount === c.v ? "bg-white text-peacock-800 font-semibold" : "bg-white/15 text-white"}`}>
              {c.label} · ₹{c.v.toLocaleString("en-IN")}
            </button>
          ))}
          <button onClick={() => { setCustom(true); haptic(8); }} className={`press rounded-full px-3.5 py-1.5 text-sm ${custom ? "bg-white font-semibold text-peacock-800" : "bg-white/15"}`}>Other amount</button>
        </div>
        {due > 0 && <p className="relative mt-3 text-xs text-peacock-100">Part payments are fine. The rest carries forward.</p>}
      </section>

      {/* Pay */}
      {payee ? (
        <section className="animate-rise mt-4 space-y-3" style={{ animationDelay: "60ms" }}>
          {ios ? (
            <div className="grid grid-cols-2 gap-3">
              {upiAppLinks(payee, amount, note).map((a) => (
                <a key={a.id} href={a.href} onClick={launched} className={`press flex items-center justify-center rounded-2xl bg-gradient-to-br ${a.color} px-3 py-4 text-sm font-semibold text-white shadow-md`}>{a.name}</a>
              ))}
            </div>
          ) : (
            <a href={upiLink(payee, amount, note)} onClick={launched}
              className="press flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-b from-saffron-500 to-saffron-600 px-4 py-4 text-base font-semibold text-white shadow-[0_10px_30px_-10px_rgb(224_108_11/0.8)]">
              Pay ₹{amount.toLocaleString("en-IN")} with any UPI app
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2}><path d="M5 12h14M13 6l6 6-6 6" /></svg>
            </a>
          )}
          <div className="glass flex items-center gap-3 rounded-2xl border border-white/70 p-3 shadow-sm">
            <div className="min-w-0 flex-1">
              <p className="text-xs text-stone-500">Paying to {payee.payee_name || payee.label}</p>
              <p className="truncate font-mono text-sm">{payee.upi_id}</p>
            </div>
            <CopyButton text={payee.upi_id} label="Copy" />
            <button onClick={() => setSheet("qr")} className="rounded-lg border border-stone-300 px-2.5 py-1 text-xs font-medium">QR</button>
          </div>
        </section>
      ) : (
        <p className="mt-4 rounded-2xl bg-amber-50 p-4 text-sm text-amber-900">No UPI account has been set up yet. You can still pay in cash.</p>
      )}

      <section className="animate-rise mt-4 grid grid-cols-3 gap-3 text-center text-xs" style={{ animationDelay: "120ms" }}>
        <Tile onClick={() => setSheet("confirm")} icon="M5 13l4 4L19 7" label="I've paid" />
        <Tile onClick={() => setSheet("cash")} icon="M3 7h18v10H3zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z" label="Paid in cash" />
        <Tile onClick={() => setSheet("later")} icon="M8 2v4M16 2v4M3 9h18M5 5h14v16H5z" label={promiseDate ? "Change date" : "Pay later"} />
      </section>

      {/* Sheets */}
      <Sheet open={sheet === "confirm"} onClose={() => setSheet(null)} title="Did the payment go through?">
        <p className="mb-3 text-sm text-stone-600">Add the screenshot from your UPI app. The accounts team will confirm it.</p>
        <ActionForm action={reportPaymentAction} onDone={done}>
          <input type="hidden" name="method" value="upi" />
          {payee && <input type="hidden" name="upi_account_id" value={payee.id} />}
          <div className="grid grid-cols-2 gap-3">
            <Field label="Amount (₹)"><input name="amount" inputMode="decimal" required defaultValue={amount || ""} className={inputCls} /></Field>
            <Field label="Paid on"><input name="paid_on" type="date" required defaultValue={today} max={today} className={inputCls} /></Field>
          </div>
          <PhotoInput name="proof" label="Payment screenshot" hint="Recommended. Helps the team approve it quickly." />
          <details className="text-sm text-stone-600"><summary className="cursor-pointer">Add UPI reference or a note</summary>
            <div className="mt-2 space-y-3">
              <Field label="UPI reference (12 digits)"><input name="utr" inputMode="numeric" maxLength={14} className={inputCls} /></Field>
              <Field label="Note"><input name="note" className={inputCls} /></Field>
            </div>
          </details>
          <Submit className="w-full">Yes, I&apos;ve paid</Submit>
        </ActionForm>
      </Sheet>

      <Sheet open={sheet === "cash"} onClose={() => setSheet(null)} title="Paid in cash">
        <ActionForm action={reportPaymentAction} onDone={done}>
          <input type="hidden" name="method" value="cash" />
          <div className="grid grid-cols-2 gap-3">
            <Field label="Amount (₹)"><input name="amount" inputMode="decimal" required defaultValue={amount || ""} className={inputCls} /></Field>
            <Field label="Paid on"><input name="paid_on" type="date" required defaultValue={today} max={today} className={inputCls} /></Field>
          </div>
          <Field label="Given to (optional)"><input name="note" placeholder="e.g. Madhava prabhu" className={inputCls} /></Field>
          <Submit className="w-full">Send for approval</Submit>
        </ActionForm>
      </Sheet>

      <Sheet open={sheet === "later"} onClose={() => setSheet(null)} title="When will you pay?">
        <p className="mb-3 text-sm text-stone-600">Reminders pause until then, and start again after that day if it&apos;s still unpaid.</p>
        <ActionForm action={promiseAction} onDone={() => { setSheet(null); router.refresh(); }}>
          <div className="flex flex-wrap gap-2">
            {dateChips.map((c) => (
              <button type="button" key={c.l} onClick={() => { setLaterDate(c.v); haptic(8); }}
                className={`press rounded-full border px-3.5 py-2 text-sm ${laterDate === c.v ? "border-peacock-700 bg-peacock-700 text-white" : "border-stone-300 bg-white"}`}>{c.l}</button>
            ))}
          </div>
          <Field label="Or pick a date"><input name="promise_date" type="date" required min={today} value={laterDate} onChange={(e) => setLaterDate(e.target.value)} className={inputCls} /></Field>
          <Field label="Note (optional)"><input name="note" placeholder="e.g. salary comes on the 5th" className={inputCls} /></Field>
          <Submit className="w-full">Save</Submit>
        </ActionForm>
      </Sheet>

      <Sheet open={sheet === "qr"} onClose={() => setSheet(null)} title="Scan to pay">
        <div className="mx-auto w-60 rounded-3xl bg-white p-4 shadow" dangerouslySetInnerHTML={{ __html: qrSvg }} />
        <p className="mt-3 text-center text-sm text-stone-600">Scan with any UPI app on another phone.</p>
      </Sheet>
    </>
  );
}

function Tile({ onClick, icon, label }: { onClick: () => void; icon: string; label: string }) {
  return (
    <button onClick={() => { haptic(8); onClick(); }} className="press glass flex flex-col items-center gap-1.5 rounded-2xl border border-white/70 px-2 py-3.5 font-medium text-stone-700 shadow-sm">
      <span className="flex h-9 w-9 items-center justify-center rounded-full bg-saffron-50 text-saffron-700">
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d={icon} /></svg>
      </span>
      {label}
    </button>
  );
}
