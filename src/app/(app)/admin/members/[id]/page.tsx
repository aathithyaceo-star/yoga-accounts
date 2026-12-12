import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { getMember, upiAccounts } from "@/lib/services/members";
import { activeCommitment, balanceOf, rentHistory } from "@/lib/services/ledger";
import { getSettings } from "@/lib/settings";
import { addDays, niceDate, todayIST } from "@/lib/dates";
import { adjustmentAction, adminPromiseAction } from "@/app/actions";
import { ActionForm, Submit } from "@/components/forms";
import { Card, Empty, Field, Money, PageTitle, inputCls } from "@/components/ui";
import { AdminNav } from "../../admin-nav";
import { MemberForm } from "../member-form";

export default async function AdminMember({ params }: PageProps<"/admin/members/[id]">) {
  await requireAdmin();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const m = await getMember(id);
  if (!m) notFound();
  const [bal, history, accounts, s, promise] = await Promise.all([balanceOf(id), rentHistory(id, 60), upiAccounts(), getSettings(), activeCommitment(id)]);
  const today = todayIST();
  const wa = m.phone ? `https://wa.me/${m.phone.replace(/\D/g, "").replace(/^(\d{10})$/, "91$1")}?text=${encodeURIComponent(`Hare Krishna ${m.name.split(" ")[0]}, your ${s.community_name} rent balance is ₹${bal.balance.toLocaleString("en-IN")}. You can pay in the app.`)}` : null;
  return (
    <>
      <PageTitle sub={m.email}>{m.name}</PageTitle>
      <AdminNav current="/admin/members" />
      {m.is_resident && (
        <Card>
          <p className="text-sm text-stone-500">Balance</p>
          <p className="text-3xl font-bold"><Money value={bal.balance} /></p>
          {bal.pending > 0 && <p className="text-sm text-amber-700"><Money value={bal.pending} /> reported, waiting for approval</p>}
          {promise && <p className="mt-1 text-sm">Promised to pay on <b>{niceDate(promise.promise_date)}</b>{promise.note ? ` (“${promise.note}”)` : ""}</p>}
          {wa && bal.balance > 0 && <a href={wa} target="_blank" className="mt-3 inline-block rounded-xl bg-emerald-600 px-3 py-2 text-sm font-semibold text-white">Send WhatsApp reminder</a>}
        </Card>
      )}

      <details className="mt-4 rounded-2xl border border-white/80 bg-white/85 backdrop-blur-sm p-4 shadow-[0_2px_12px_-4px_rgb(28_39_64/0.12)]">
        <summary className="cursor-pointer font-semibold">Edit details</summary>
        <div className="mt-3"><MemberForm m={m} accounts={accounts} defaultRent={s.default_rent} /></div>
      </details>

      {m.is_resident && (
        <>
          <details className="mt-3 rounded-2xl border border-white/80 bg-white/85 backdrop-blur-sm p-4 shadow-[0_2px_12px_-4px_rgb(28_39_64/0.12)]">
            <summary className="cursor-pointer font-semibold">Add a charge or credit</summary>
            <ActionForm action={adjustmentAction} className="mt-3 space-y-3">
              <input type="hidden" name="member_id" value={m.id} />
              <fieldset className="flex gap-4 text-sm">
                <label className="flex items-center gap-2"><input type="radio" name="direction" value="charge" defaultChecked /> Charge (they owe more)</label>
                <label className="flex items-center gap-2"><input type="radio" name="direction" value="credit" /> Credit (they owe less)</label>
              </fieldset>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Amount (₹)"><input name="amount" inputMode="decimal" required className={inputCls} /></Field>
                <Field label="Reason"><input name="reason" required placeholder="e.g. Electricity, discount" className={inputCls} /></Field>
              </div>
              <Submit variant="plain" className="w-full">Save</Submit>
            </ActionForm>
          </details>
          <details className="mt-3 rounded-2xl border border-white/80 bg-white/85 backdrop-blur-sm p-4 shadow-[0_2px_12px_-4px_rgb(28_39_64/0.12)]">
            <summary className="cursor-pointer font-semibold">Note a promised pay date</summary>
            <ActionForm action={adminPromiseAction} className="mt-3 space-y-3">
              <input type="hidden" name="member_id" value={m.id} />
              <div className="grid grid-cols-2 gap-3">
                <Field label="Will pay on"><input name="promise_date" type="date" required min={today} defaultValue={addDays(today, 3)} className={inputCls} /></Field>
                <Field label="Amount (optional)"><input name="amount" inputMode="decimal" className={inputCls} /></Field>
              </div>
              <Field label="Note"><input name="note" className={inputCls} /></Field>
              <Submit variant="plain" className="w-full">Save</Submit>
            </ActionForm>
          </details>
          <Card title="History" className="mt-4">
            {history.length === 0 ? <Empty>Nothing yet.</Empty> : (
              <ul className="divide-y divide-stone-100 text-sm">
                {history.map((h, i) => (
                  <li key={i} className="flex justify-between gap-3 py-2"><span className={h.pending ? "text-amber-800" : ""}>{h.text}<span className="block text-xs text-stone-500">{niceDate(h.date)}</span></span><Money value={h.amount} className={h.amount < 0 ? "text-emerald-700" : ""} /></li>
                ))}
              </ul>
            )}
          </Card>
        </>
      )}
    </>
  );
}
