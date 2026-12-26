import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { listMembers } from "@/lib/services/members";
import { latestCycle } from "@/lib/services/ledger";
import { db } from "@/lib/db";
import { cycleFor, cycleName, niceDate, todayIST } from "@/lib/dates";
import { getSettings } from "@/lib/settings";
import { Card, Money, PageTitle } from "@/components/ui";
import { AdminNav } from "./admin-nav";
import { adminCounts } from "./counts";
import { GenerateRent, RunDaily } from "./run-buttons";

export default async function AdminHome() {
  await requireAdmin();
  const sql = db();
  const [people, counts, cycle, s, [lastRun], [month]] = await Promise.all([
    listMembers(), adminCounts(), latestCycle(), getSettings(),
    sql<{ run_on: string; created_at: Date }[]>`select run_on, created_at from job_runs where job = 'daily' order by created_at desc limit 1`,
    sql<{ collected: number; payouts: number }[]>`
      select (select coalesce(sum(amount), 0) from payments where status = 'confirmed' and paid_on >= date_trunc('month', now() at time zone 'Asia/Kolkata')) as collected,
             (select coalesce(sum(amount), 0) from reimbursements where status = 'approved' and settlement = 'payout' and paid_out_at is null) as payouts`,
  ]);
  const residents = people.filter((p) => p.is_resident);
  const owing = residents.filter((p) => p.balance > 0).sort((a, b) => b.balance - a.balance);
  const outstanding = owing.reduce((t, p) => t + p.balance, 0);
  return (
    <>
      <PageTitle sub={cycle ? `Latest rent: ${cycleName(cycle)}` : "No rent added yet"}>Accounts</PageTitle>
      <AdminNav current="/admin" counts={counts} />
      <div className="grid grid-cols-2 gap-3">
        <Stat label="Still to collect" value={<Money value={outstanding} />} sub={`${owing.length} of ${residents.length} people`} />
        <Stat label="Collected this month" value={<Money value={month.collected} />} />
        <Stat label="Payments to approve" value={counts["/admin/payments"]} href="/admin/payments" />
        <Stat label="Claims to review" value={counts["/admin/claims"]} href="/admin/claims" sub={month.payouts ? <>Owed to people: <Money value={month.payouts} /></> : undefined} />
        {counts["/admin/rent-requests"] > 0 && <Stat label="Lower rent requests" value={counts["/admin/rent-requests"]} href="/admin/rent-requests" />}
      </div>

      <Card title="Who still owes" className="mt-4" action={<a href="/api/export/balances" className="text-xs text-stone-500 underline">Download CSV</a>}>
        {owing.length === 0 ? <p className="text-sm text-emerald-700">Everyone has paid. 🙏</p> : (
          <ul className="divide-y divide-stone-100 text-sm">
            {owing.map((p) => (
              <li key={p.id}>
                <Link href={`/admin/members/${p.id}`} className="flex items-center justify-between py-2">
                  <span>{p.name}{p.promise_date && <span className="ml-2 text-xs text-stone-500">will pay {niceDate(p.promise_date)}</span>}{p.pending > 0 && <span className="ml-2 text-xs text-amber-700">reported <Money value={p.pending} /></span>}</span>
                  <Money value={p.balance} className="font-medium" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title="Daily reminders" className="mt-4">
        <p className="mb-2 text-xs text-stone-500">Last run: {lastRun ? niceDate(lastRun.run_on) : "never"}. Rent is added on the {s.rent_day}th, then reminders every {s.followup_every_days} days until paid.</p>
        <RunDaily />
      </Card>
      <Card title="Add rent by hand" className="mt-4">
        <p className="mb-2 text-sm text-stone-600">Normally automatic on rent day. Use this for a new month early, or for someone who joined late (people who already have it are skipped).</p>
        <GenerateRent cycle={cycleFor(todayIST(), s.rent_cycle)} />
      </Card>
      <Card title="Downloads" className="mt-4">
        <div className="flex flex-wrap gap-2 text-sm">
          {[["payments", "Payments"], ["claims", "Reimbursements"], ["balances", "Balances"], ["splits", "Shared expenses"]].map(([k, l]) => (
            <a key={k} href={`/api/export/${k}`} className="rounded-lg border border-stone-300 px-3 py-1.5">{l} CSV</a>
          ))}
        </div>
      </Card>
    </>
  );
}

function Stat({ label, value, sub, href }: { label: string; value: React.ReactNode; sub?: React.ReactNode; href?: string }) {
  const inner = (<><p className="text-xs text-stone-500">{label}</p><p className="mt-1 text-2xl font-bold text-peacock-800">{value}</p>{sub && <p className="text-xs text-stone-500">{sub}</p>}</>);
  return href ? <Link href={href} className="rounded-2xl border border-stone-200 bg-white p-3 shadow-sm">{inner}</Link> : <div className="rounded-2xl border border-stone-200 bg-white p-3 shadow-sm">{inner}</div>;
}
