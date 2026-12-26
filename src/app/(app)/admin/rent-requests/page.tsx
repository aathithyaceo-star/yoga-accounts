import { requireAdmin } from "@/lib/auth";
import { cycleName } from "@/lib/dates";
import { inr } from "@/lib/money";
import { dayCount, decidedRentRequests, pendingRentRequests } from "@/lib/services/rent-requests";
import { deckRentRequestAction } from "@/app/actions";
import { SwipeDeck } from "@/components/swipe-deck";
import { Avatar } from "@/components/fx";
import { Badge, Card, Empty, Money, PageTitle } from "@/components/ui";
import { AdminNav } from "../admin-nav";
import { adminCounts } from "../counts";

const owes = (n: number) => (n > 0 ? `owes ${inr(n)}` : n < 0 ? `has ${inr(n)} extra` : "owes nothing");

export default async function AdminRentRequests() {
  await requireAdmin();
  const [pending, decided, counts] = await Promise.all([pendingRentRequests(), decidedRentRequests(), adminCounts()]);
  return (
    <>
      <PageTitle sub="From residents who stayed only part of the month.">Lower rent requests</PageTitle>
      <AdminNav current="/admin/rent-requests" counts={counts} />
      <h2 className="mb-3 text-lg text-peacock-800">To review</h2>
      <SwipeDeck decide={deckRentRequestAction} emptyText="No rent requests waiting."
        items={pending.map((r) => ({
          id: r.id, approveLabel: "Approve", rejectLabel: "Reject",
          content: (
            <div>
              <div className="flex items-center gap-3">
                <Avatar name={r.name} size={44} />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{r.name}</p>
                  <p className="text-xs text-stone-500">Rent for {cycleName(r.cycle)}</p>
                </div>
              </div>
              <p className="mt-4 text-4xl font-bold tracking-tight text-peacock-900"><Money value={r.new_amount} /></p>
              <p className="text-sm text-stone-600">instead of <Money value={r.rent} /></p>
              <p className="mt-3 text-sm">Says they stayed <b>{dayCount(r.days_stayed)}</b> in {cycleName(r.stay_month)}.</p>
              {r.note && <p className="mt-1 text-sm text-stone-600">“{r.note}”</p>}
              <p className="mt-3 text-xs text-stone-500">Now {owes(r.balance)}. If you approve, {owes(r.balance - (r.rent - r.new_amount))}.{r.pending > 0 ? ` ${inr(r.pending)} reported, not yet approved.` : ""}</p>
            </div>
          ),
          extra: <input name="note" placeholder="Note to resident (optional)" className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm" />,
        }))} />

      <h2 className="mb-2 mt-6 text-lg text-peacock-800">Recently decided</h2>
      <Card>
        {decided.length === 0 ? <Empty>None yet.</Empty> : (
          <ul className="divide-y divide-stone-100 text-sm">
            {decided.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-2 py-2">
                <span>{r.name} <span className="block text-xs text-stone-500">{cycleName(r.cycle)} · {dayCount(r.days_stayed)} · <Money value={r.old_amount} /> to <Money value={r.new_amount} /></span></span>
                {r.status === "rejected" ? <Badge tone="red">Rejected</Badge> : <Badge tone="green">Approved</Badge>}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
