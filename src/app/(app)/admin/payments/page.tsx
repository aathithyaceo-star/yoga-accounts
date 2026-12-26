import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { listMembers, upiAccounts } from "@/lib/services/members";
import { niceDate, todayIST } from "@/lib/dates";
import { deckPaymentAction, recordPaymentAction } from "@/app/actions";
import { SwipeDeck } from "@/components/swipe-deck";
import { Avatar } from "@/components/fx";
import { ActionForm, Submit } from "@/components/forms";
import { Badge, Card, Empty, Field, Money, PageTitle, inputCls } from "@/components/ui";
import { AdminNav } from "../admin-nav";
import { adminCounts } from "../counts";

type Row = { id: string; name: string; amount: number; paid_on: string; method: string; utr: string | null; note: string; proof_path: string | null; upi_label: string | null; status: string; balance: number };

export default async function AdminPayments() {
  await requireAdmin();
  const sql = db();
  const [pending, recent, people, accounts, counts] = await Promise.all([
    sql<Row[]>`select p.id, m.name, p.amount, p.paid_on, p.method, p.utr, p.note, p.proof_path, u.label as upi_label, p.status, coalesce(b.balance, 0) as balance
                 from payments p join members m on m.id = p.member_id left join upi_accounts u on u.id = p.upi_account_id
                 left join member_balances b on b.member_id = p.member_id
                where p.status = 'pending' order by p.created_at`,
    sql<Row[]>`select p.id, m.name, p.amount, p.paid_on, p.method, p.utr, p.note, p.proof_path, u.label as upi_label, p.status, 0 as balance
                 from payments p join members m on m.id = p.member_id left join upi_accounts u on u.id = p.upi_account_id
                where p.status <> 'pending' order by p.confirmed_at desc nulls last limit 30`,
    listMembers(), upiAccounts(), adminCounts(),
  ]);
  return (
    <>
      <PageTitle>Payments</PageTitle>
      <AdminNav current="/admin/payments" counts={counts} />
      <h2 className="mb-3 text-lg text-peacock-800">To approve</h2>
      <SwipeDeck decide={deckPaymentAction} emptyText="No payments waiting for approval."
        items={pending.map((p) => ({
          id: p.id, approveLabel: "Received", rejectLabel: "Not received",
          content: (
            <div>
              <div className="flex items-center gap-3">
                <Avatar name={p.name} size={44} />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{p.name}</p>
                  <p className="text-xs text-stone-500">{p.method === "cash" ? "Cash" : `UPI${p.upi_label ? ` → ${p.upi_label}` : ""}`} · {niceDate(p.paid_on)}</p>
                </div>
              </div>
              <p className="mt-4 text-4xl font-bold tracking-tight text-peacock-900"><Money value={p.amount} /></p>
              <p className="text-xs text-stone-500">Owed <Money value={p.balance} /> before this</p>
              {p.utr && <p className="mt-2 inline-block rounded-lg bg-stone-100 px-2 py-1 font-mono text-xs">UTR {p.utr}</p>}
              {p.note && <p className="mt-2 text-sm text-stone-600">“{p.note}”</p>}
              {p.proof_path && (p.proof_path.endsWith(".pdf")
                ? <a href={`/api/files/${p.proof_path}`} target="_blank" className="mt-3 block text-sm underline">View receipt (PDF)</a>
                // eslint-disable-next-line @next/next/no-img-element
                : <a href={`/api/files/${p.proof_path}`} target="_blank" className="mt-3 block"><img src={`/api/files/${p.proof_path}`} loading="lazy" decoding="async" alt="Payment screenshot" draggable={false} className="max-h-72 w-full rounded-2xl object-cover object-top" /></a>)}
            </div>
          ),
          extra: (
            <details className="text-xs text-stone-600">
              <summary className="cursor-pointer">Different amount or a note</summary>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <input name="amount" inputMode="decimal" placeholder="Actual amount" className="rounded-xl border border-stone-300 px-3 py-2 text-sm" />
                <input name="note" placeholder="Note to resident" className="rounded-xl border border-stone-300 px-3 py-2 text-sm" />
              </div>
            </details>
          ),
        }))} />

      <details className="mt-6 rounded-2xl border border-white/80 bg-white/85 backdrop-blur-sm p-4 shadow-[0_2px_12px_-4px_rgb(28_39_64/0.12)]">
        <summary className="cursor-pointer font-semibold">+ Record a payment yourself</summary>
        <ActionForm action={recordPaymentAction} className="mt-3 space-y-3">
          <Field label="Resident">
            <select name="member_id" required defaultValue="" className={inputCls}>
              <option value="" disabled>Pick a person</option>
              {people.filter((m) => m.is_resident).map((m) => <option key={m.id} value={m.id}>{m.name} (owes ₹{m.balance.toLocaleString("en-IN")})</option>)}
            </select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Amount (₹)"><input name="amount" inputMode="decimal" required className={inputCls} /></Field>
            <Field label="Date"><input name="paid_on" type="date" defaultValue={todayIST()} className={inputCls} /></Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="How"><select name="method" className={inputCls}><option value="cash">Cash</option><option value="upi">UPI</option></select></Field>
            <Field label="UPI account"><select name="upi_account_id" className={inputCls}><option value="">—</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}</select></Field>
          </div>
          <Field label="Note"><input name="note" className={inputCls} /></Field>
          <Submit className="w-full">Record payment</Submit>
        </ActionForm>
      </details>

      <h2 className="mb-2 mt-6 text-lg text-peacock-800">Recently decided</h2>
      <Card>
        {recent.length === 0 ? <Empty>None yet.</Empty> : (
          <ul className="divide-y divide-stone-100 text-sm">
            {recent.map((p) => (
              <li key={p.id} className="flex items-center justify-between py-2">
                <span>{p.name} <span className="text-xs text-stone-500">{p.method} · {niceDate(p.paid_on)}</span></span>
                <span className="flex items-center gap-2"><Money value={p.amount} />{p.status === "rejected" ? <Badge tone="red">Rejected</Badge> : <Badge tone="green">OK</Badge>}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
