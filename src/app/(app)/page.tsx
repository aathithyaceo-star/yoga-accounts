import Link from "next/link";
import { managesServices, requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { balanceOf, latestCycle, rentHistory, activeCommitment, type HistoryItem } from "@/lib/services/ledger";
import { balancesWithOthers } from "@/lib/services/splits";
import { shortStayFor } from "@/lib/services/rent-requests";
import { slotsWhere, slotWhen } from "@/lib/services/roster";
import { ShortStayCard } from "@/components/short-stay";
import { cycleName, niceDate, ordinal, todayIST, daysBetween } from "@/lib/dates";
import { getSettings } from "@/lib/settings";
import { cancelPromiseAction } from "@/app/actions";
import { Money } from "@/components/ui";
import { Avatar, CountUp, Ring } from "@/components/fx";
import { Mantra, PeacockFeather } from "@/components/art";

export default async function Home() {
  const user = await requireUser();
  const [s, cycle] = await Promise.all([getSettings(), latestCycle()]);
  const hour = Number(new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", hour12: false }).format(new Date()));
  const greet = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  if (!user.is_resident) {
    return (
      <>
        <Hero name={user.name} greet={greet}>
          <p className="mt-4 text-sm text-peacock-100">{user.is_admin ? <>You&apos;re on the accounts team. Everything you need is in the Admin tab.</> : "Hare Kṛṣṇa 🙏"}</p>
          {managesServices(user) && <Link href="/services/manage" className="press mr-2 mt-4 inline-flex rounded-2xl bg-white/15 px-4 py-2.5 text-sm font-semibold">Plan services</Link>}
          {user.is_admin && <Link href="/admin" className="press mt-4 inline-flex rounded-2xl bg-white px-4 py-2.5 text-sm font-semibold text-peacock-800">Open admin</Link>}
        </Hero>
        <Mantra />
      </>
    );
  }

  const [bal, history, promise, splits, [charge], stay, [service]] = await Promise.all([
    balanceOf(user.id), rentHistory(user.id, 40), activeCommitment(user.id), balancesWithOthers(user.id),
    db()<{ amount: number }[]>`select amount from rent_charges where member_id = ${user.id} and cycle = ${cycle ?? ""}`,
    shortStayFor(user.id), slotsWhere({ member: user.id, upcoming: true }),
  ]);
  const monthRent = charge?.amount ?? 0;
  const owes = bal.balance > 0;
  const pct = monthRent > 0 ? (monthRent - Math.max(0, bal.balance)) / monthRent : owes ? 0 : 1;
  const today = todayIST();
  const owe = splits.iOwe.reduce((t, x) => t + x.amount, 0);
  const owed = splits.owedToMe.reduce((t, x) => t + x.amount, 0);

  return (
    <>
      <Hero name={user.name} greet={greet}>
        <div className="mt-5 flex items-center gap-5">
          <Ring pct={pct}>
            <span className="text-2xl font-bold">{Math.round(Math.max(0, Math.min(1, pct)) * 100)}%</span>
            <span className="text-[10px] uppercase tracking-wider text-peacock-100">paid</span>
          </Ring>
          <div className="min-w-0">
            <p className="text-xs uppercase tracking-wider text-peacock-100">{owes ? `Due · ${cycleName(cycle)}` : bal.balance < 0 ? "Extra credit" : `All paid · ${cycleName(cycle)}`}</p>
            <p className="text-4xl font-bold tracking-tight"><CountUp value={Math.abs(bal.balance)} /></p>
            {owes && !promise && <p className="text-xs text-peacock-100">Please pay by the {ordinal(s.due_day)}</p>}
            {bal.pending > 0 && <p className="mt-1 inline-flex rounded-full bg-white/15 px-2.5 py-0.5 text-xs">₹{bal.pending.toLocaleString("en-IN")} awaiting approval</p>}
          </div>
        </div>
        {owes ? (
          <Link href="/pay" className="press mt-5 flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-b from-saffron-500 to-saffron-600 py-3.5 font-semibold text-white shadow-[0_10px_30px_-10px_rgb(242_129_29/0.9)]">
            Pay now
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2}><path d="M5 12h14M13 6l6 6-6 6" /></svg>
          </Link>
        ) : (
          <p className="mt-5 rounded-2xl bg-white/10 py-3 text-center text-sm">Hare Kṛṣṇa, you&apos;re all settled 🙏</p>
        )}
        {promise && (
          <form action={cancelPromiseAction} className="mt-3 flex items-center justify-between gap-2 rounded-2xl bg-white/10 px-3 py-2 text-xs">
            <span>Paying on <b>{niceDate(promise.promise_date)}</b> ({Math.max(0, daysBetween(today, promise.promise_date))} days). Reminders paused.</span>
            <button className="underline opacity-80">Undo</button>
          </form>
        )}
      </Hero>

      <div className="animate-rise mt-4 grid grid-cols-4 gap-2.5" style={{ animationDelay: "80ms" }}>
        <Action href="/pay" label="Pay" icon="M3 7h18v10H3zM3 11h18" />
        <Action href="/pay?later=1" label="Pay later" icon="M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z" />
        <Action href="/splits?new=1" label="Split" icon="M8 7a3 3 0 1 0 0 .01M16 9a3 3 0 1 0 0 .01M2 20a6 6 0 0 1 12 0M12.5 15.5A6 6 0 0 1 22 20" />
        <Action href="/claims?new=1" label="Claim" icon="M6 2h9l5 5v15H6zM14 2v6h6M12 11v6M9 14h6" />
      </div>

      {service && (
        <Link href="/services" className="press animate-rise mt-4 flex items-center gap-3 rounded-3xl border border-white/80 bg-white/85 p-4 shadow-[0_2px_12px_-4px_rgb(28_39_64/0.12)]">
          <span className="min-w-0 flex-1 text-sm"><span className="block text-xs text-stone-500">Your next service</span><b className="block truncate">{service.service}</b><span className="text-stone-600">{slotWhen(service)}</span></span>
          <svg viewBox="0 0 24 24" className="h-5 w-5 text-stone-400" fill="none" stroke="currentColor" strokeWidth={2}><path d="M9 6l6 6-6 6" /></svg>
        </Link>
      )}

      {stay && <ShortStayCard stay={stay} rents={{ short_stay_rent: s.short_stay_rent, very_short_stay_rent: s.very_short_stay_rent }} />}

      {(owe > 0 || owed > 0) && (
        <Link href="/splits" className="press animate-rise mt-4 flex items-center gap-3 rounded-3xl border border-white/80 bg-white/85 p-4 shadow-[0_2px_12px_-4px_rgb(28_39_64/0.12)]" style={{ animationDelay: "140ms" }}>
          <div className="flex -space-x-2">{[...splits.iOwe, ...splits.owedToMe].slice(0, 3).map((x) => <span key={x.id} className="rounded-full ring-2 ring-white"><Avatar name={x.name} size={32} /></span>)}</div>
          <div className="flex-1 text-sm">
            {owe > 0 && <p>You owe <b className="text-saffron-700">₹{owe.toLocaleString("en-IN")}</b></p>}
            {owed > 0 && <p>You&apos;re owed <b className="text-emerald-700">₹{owed.toLocaleString("en-IN")}</b></p>}
          </div>
          <svg viewBox="0 0 24 24" className="h-5 w-5 text-stone-400" fill="none" stroke="currentColor" strokeWidth={2}><path d="M9 6l6 6-6 6" /></svg>
        </Link>
      )}

      <section className="animate-rise mt-6" style={{ animationDelay: "200ms" }}>
        <h2 className="mb-2 px-1 text-lg text-peacock-800">Activity</h2>
        <Timeline items={history} />
      </section>
      <Mantra />
    </>
  );
}

function Hero({ name, greet, children }: { name: string; greet: string; children: React.ReactNode }) {
  return (
    <section className="animate-rise relative -mx-4 -mt-4 overflow-hidden rounded-b-[36px] bg-gradient-to-br from-peacock-900 via-peacock-800 to-peacock-700 px-5 pb-6 pt-[max(1.25rem,env(safe-area-inset-top))] text-white shadow-[0_20px_50px_-20px_rgb(28_39_64/0.7)]">
      <div className="animate-glow absolute -right-20 -top-24 h-72 w-72 rounded-full bg-saffron-500/30 blur-3xl" />
      <div className="animate-glow absolute -bottom-24 -left-16 h-60 w-60 rounded-full bg-lotus-400/20 blur-3xl" style={{ animationDelay: "-3s" }} />
      <PeacockFeather className="absolute -right-2 top-2 h-40 w-24 rotate-[28deg] opacity-25" />
      <div className="relative flex items-start justify-between">
        <div>
          <p className="font-display text-sm text-gold-300">Hare Kṛṣṇa · {greet}</p>
          <h1 className="text-3xl">{name.split(" ")[0]}</h1>
        </div>
        <Link href="/profile" className="press rounded-full ring-2 ring-white/30" aria-label="Profile"><Avatar name={name} size={40} /></Link>
      </div>
      <div className="relative">{children}</div>
    </section>
  );
}

function Action({ href, label, icon }: { href: string; label: string; icon: string }) {
  return (
    <Link href={href} className="press flex flex-col items-center gap-1.5 rounded-3xl border border-white/80 bg-white/85 py-3 text-xs font-medium text-stone-700 shadow-[0_2px_12px_-4px_rgb(28_39_64/0.12)]">
      <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-peacock-50 to-peacock-100 text-peacock-700">
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round"><path d={icon} /></svg>
      </span>
      {label}
    </Link>
  );
}

function Timeline({ items }: { items: HistoryItem[] }) {
  if (!items.length) return <p className="rounded-3xl bg-white/70 p-6 text-center text-sm text-stone-500">Your rent, payments and credits will show here.</p>;
  const groups = new Map<string, HistoryItem[]>();
  for (const h of items) { const k = h.date.slice(0, 7); groups.set(k, [...(groups.get(k) ?? []), h]); }
  return (
    <div className="space-y-4">
      {[...groups].map(([month, list]) => (
        <div key={month}>
          <p className="mb-1.5 px-1 text-xs font-semibold uppercase tracking-wider text-stone-400">{cycleName(month)}</p>
          <ul className="divide-y divide-stone-100 overflow-hidden rounded-3xl border border-white/80 bg-white/85 shadow-[0_2px_12px_-4px_rgb(28_39_64/0.12)]">
            {list.map((h, i) => {
              const credit = h.amount < 0;
              return (
                <li key={i} className="flex items-center gap-3 px-4 py-3 text-sm">
                  <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${h.pending ? "bg-amber-100 text-amber-700" : credit ? "bg-emerald-50 text-emerald-700" : "bg-peacock-50 text-peacock-700"}`}>
                    <svg viewBox="0 0 24 24" className="h-4.5 w-4.5 h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round"><path d={h.pending ? "M12 7v5l3 2" : credit ? "M5 13l4 4L19 7" : "M3 10.5 12 3l9 7.5V21H3z"} /></svg>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{h.text}</span>
                    <span className="text-xs text-stone-500">{niceDate(h.date)}</span>
                  </span>
                  <Money value={h.amount} className={`font-semibold ${credit ? "text-emerald-700" : "text-stone-800"}`} />
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}
