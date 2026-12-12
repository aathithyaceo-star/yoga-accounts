import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { niceDate, todayIST } from "@/lib/dates";
import { submitClaimAction, withdrawClaimAction } from "@/app/actions";
import { ActionForm, PhotoInput, Submit } from "@/components/forms";
import { Badge, Card, Empty, Field, Money, PageTitle, inputCls } from "@/components/ui";
import { SheetLauncher } from "@/components/fx";

const CAT_ICON: Record<string, string> = { R: "🏠", G: "🛒", V: "🥕", DY: "🥛", YM: "🛠️", C: "🍲", DD: "🪔", M: "🧾", YP: "📚", B: "🙏", PP: "🍬", CE: "⛺" };

function Stat({ label, value }: { label: string; value: number }) {
  return <div className="rounded-3xl border border-white/80 bg-white/85 p-4 shadow-sm"><p className="text-xs text-stone-500">{label}</p><p className="mt-1 text-2xl font-bold text-peacock-800"><Money value={value} /></p></div>;
}

export default async function ClaimsPage() {
  const user = await requireUser();
  const sql = db();
  const [cats, claims] = await Promise.all([
    sql<{ code: string; name: string }[]>`select code, name from categories where active order by sort, name`,
    sql<{ id: string; category: string; event: string; description: string; amount: number; spent_on: string; status: string; settlement: string | null; paid_out_at: string | null; admin_note: string }[]>`
      select id, category, event, description, amount, spent_on, status, settlement, paid_out_at, admin_note
        from reimbursements where member_id = ${user.id} order by created_at desc limit 50`,
  ]);
  const today = todayIST();
  return (
    <>
      <PageTitle sub="Get money back for things you bought for the community.">Reimbursements</PageTitle>
      <SheetLauncher label="New claim" title="New reimbursement claim">
        <ActionForm action={submitClaimAction}>
          <div>
            <p className="mb-1.5 text-sm font-medium text-stone-700">Category</p>
            <div className="grid grid-cols-3 gap-2">
              {cats.map((c) => (
                <label key={c.code} className="press cursor-pointer">
                  <input type="radio" name="category" value={c.code} required className="peer sr-only" />
                  <span className="flex h-full flex-col items-center justify-center gap-0.5 rounded-2xl border border-stone-200 bg-white px-1.5 py-2.5 text-center text-[11px] leading-tight text-stone-700 transition peer-checked:border-peacock-700 peer-checked:bg-peacock-700 peer-checked:text-white">
                    <span className="text-lg">{CAT_ICON[c.code] ?? "🧾"}</span>{c.name}
                  </span>
                </label>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Amount (₹)"><input name="amount" inputMode="decimal" required className={inputCls} /></Field>
            <Field label="Date"><input name="spent_on" type="date" required defaultValue={today} max={today} className={inputCls} /></Field>
          </div>
          <Field label="What did you buy?"><input name="description" required className={inputCls} /></Field>
          <Field label="Event (optional)"><input name="event" placeholder="e.g. Sunday feast" className={inputCls} /></Field>
          <PhotoInput name="bill" label="Bill photo" hint="Snap the bill or pick from gallery" />
          <Submit className="w-full">Send claim</Submit>
        </ActionForm>
      </SheetLauncher>

      {claims.some((c) => c.status === "pending" || (c.status === "approved" && c.settlement === "payout" && !c.paid_out_at)) && (
        <div className="mb-4 grid grid-cols-2 gap-3">
          <Stat label="Waiting for approval" value={claims.filter((c) => c.status === "pending").reduce((t, c) => t + c.amount, 0)} />
          <Stat label="Approved, to be paid" value={claims.filter((c) => c.status === "approved" && c.settlement === "payout" && !c.paid_out_at).reduce((t, c) => t + c.amount, 0)} />
        </div>
      )}

      <h2 className="mb-2 px-1 text-lg text-peacock-800">My claims</h2>
      {claims.length === 0 ? <Empty>No claims yet.</Empty> : (
        <Card>
          <ul className="divide-y divide-stone-100">
            {claims.map((c) => (
              <li key={c.id} className="flex items-start justify-between gap-3 py-2.5 text-sm">
                <div>
                  <p>{c.description}{c.event ? ` · ${c.event}` : ""}</p>
                  <p className="text-xs text-stone-500">{c.category} · {niceDate(c.spent_on)}</p>
                  {c.admin_note && <p className="text-xs text-stone-600">{c.admin_note}</p>}
                </div>
                <div className="text-right">
                  <Money value={c.amount} className="font-medium" />
                  <div className="mt-0.5"><ClaimStatus c={c} /></div>
                  {c.status === "pending" && (
                    <form action={withdrawClaimAction}><input type="hidden" name="id" value={c.id} /><button className="mt-1 text-xs text-stone-500 underline">Withdraw</button></form>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}

function ClaimStatus({ c }: { c: { status: string; settlement: string | null; paid_out_at: string | null } }) {
  if (c.status === "pending") return <Badge tone="amber">Waiting</Badge>;
  if (c.status === "rejected") return <Badge tone="red">Not approved</Badge>;
  if (c.status === "withdrawn") return <Badge>Withdrawn</Badge>;
  if (c.settlement === "rent") return <Badge tone="green">Taken off rent</Badge>;
  return c.paid_out_at ? <Badge tone="green">Paid to you</Badge> : <Badge tone="blue">Approved, to be paid</Badge>;
}
