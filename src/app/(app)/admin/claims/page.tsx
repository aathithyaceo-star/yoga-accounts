import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { niceDate } from "@/lib/dates";
import { deckClaimAction, paidOutAction } from "@/app/actions";
import { SwipeDeck } from "@/components/swipe-deck";
import { Avatar } from "@/components/fx";
import { ConfirmButton } from "@/components/forms";
import { Card, Empty, Money, PageTitle } from "@/components/ui";
import { AdminNav } from "../admin-nav";
import { adminCounts } from "../counts";

type Claim = { id: string; name: string; is_resident: boolean; category: string; cat_name: string; event: string; description: string; amount: number; spent_on: string; bill_path: string | null; settlement: string | null; decided_at: Date | null };

export default async function AdminClaims() {
  await requireAdmin();
  const sql = db();
  const [pending, toPay, totals, counts] = await Promise.all([
    sql<Claim[]>`select r.id, m.name, m.is_resident, r.category, c.name as cat_name, r.event, r.description, r.amount, r.spent_on, r.bill_path, r.settlement, r.decided_at
                   from reimbursements r join members m on m.id = r.member_id join categories c on c.code = r.category
                  where r.status = 'pending' order by r.created_at`,
    sql<Claim[]>`select r.id, m.name, m.is_resident, r.category, c.name as cat_name, r.event, r.description, r.amount, r.spent_on, r.bill_path, r.settlement, r.decided_at
                   from reimbursements r join members m on m.id = r.member_id join categories c on c.code = r.category
                  where r.status = 'approved' and r.settlement = 'payout' and r.paid_out_at is null order by m.name, r.decided_at`,
    sql<{ name: string; total: number; n: number }[]>`
      select c.name, sum(r.amount) as total, count(*)::int as n from reimbursements r join categories c on c.code = r.category
       where r.status = 'approved' and r.spent_on >= date_trunc('month', now() at time zone 'Asia/Kolkata') group by c.name order by total desc`,
    adminCounts(),
  ]);
  return (
    <>
      <PageTitle>Reimbursements</PageTitle>
      <AdminNav current="/admin/claims" counts={counts} />
      <h2 className="mb-3 text-lg text-peacock-800">To review</h2>
      <SwipeDeck decide={deckClaimAction} emptyText="No claims waiting."
        items={pending.map((c) => ({
          id: c.id, approveLabel: "Approve", rejectLabel: "Reject",
          content: (
            <div>
              <div className="flex items-center gap-3">
                <Avatar name={c.name} size={44} />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{c.name}</p>
                  <p className="text-xs text-stone-500">{c.cat_name} · {niceDate(c.spent_on)}</p>
                </div>
              </div>
              <p className="mt-4 text-4xl font-bold tracking-tight text-peacock-900"><Money value={c.amount} /></p>
              <p className="text-sm text-stone-700">{c.description}{c.event ? ` · ${c.event}` : ""}</p>
              {c.bill_path ? (c.bill_path.endsWith(".pdf")
                ? <a href={`/api/files/${c.bill_path}`} target="_blank" className="mt-3 block text-sm underline">View bill (PDF)</a>
                // eslint-disable-next-line @next/next/no-img-element
                : <a href={`/api/files/${c.bill_path}`} target="_blank" className="mt-3 block"><img src={`/api/files/${c.bill_path}`} loading="lazy" decoding="async" alt="Bill" draggable={false} className="max-h-72 w-full rounded-2xl object-cover object-top" /></a>)
                : <p className="mt-3 inline-block rounded-lg bg-amber-50 px-2 py-1 text-xs text-amber-800">No bill attached</p>}
            </div>
          ),
          extra: (
            <div className="space-y-2 text-sm">
              {c.is_resident && <label className="flex items-center gap-2"><input type="checkbox" name="to_rent" /> Take it off their rent instead of paying back</label>}
              <input name="note" placeholder="Note (optional)" className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm" />
            </div>
          ),
        }))} />

      <h2 className="mb-2 mt-6 text-lg text-peacock-800">Approved, still to pay back <span className="font-sans">({toPay.length})</span></h2>
      <Card>
        {toPay.length === 0 ? <Empty>Nobody is waiting for money.</Empty> : (
          <ul className="divide-y divide-stone-100 text-sm">
            {toPay.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-2 py-2">
                <span>{c.name} <span className="text-xs text-stone-500">{c.description}</span></span>
                <span className="flex items-center gap-2"><Money value={c.amount} />
                  <form action={paidOutAction}><input type="hidden" name="id" value={c.id} />
                    <ConfirmButton message={`Mark ₹${c.amount} as paid to ${c.name}?`} className="rounded-lg border border-stone-300 px-2 py-0.5 text-xs">Paid</ConfirmButton></form>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <h2 className="mb-2 mt-6 text-lg text-peacock-800">This month by category</h2>
      <Card action={<a href="/api/export/claims" className="text-xs text-stone-500 underline">Download all (CSV)</a>}>
        {totals.length === 0 ? <Empty>No approved claims this month.</Empty> : (
          <ul className="divide-y divide-stone-100 text-sm">
            {totals.map((t) => <li key={t.name} className="flex justify-between py-1.5"><span>{t.name} <span className="text-xs text-stone-500">({t.n})</span></span><Money value={t.total} /></li>)}
          </ul>
        )}
      </Card>
    </>
  );
}
