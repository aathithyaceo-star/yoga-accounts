"use client";

import { saveSettingsAction, saveUpiAction } from "@/app/actions";
import { ActionForm, Submit } from "@/components/forms";
import { Field, inputCls } from "@/components/ui";
import type { Settings } from "@/lib/settings";
import type { UpiAccount } from "@/lib/services/members";

export function SettingsForm({ s }: { s: Settings }) {
  return (
    <ActionForm action={saveSettingsAction} reset={false}>
      <Field label="Community name"><input name="community_name" defaultValue={s.community_name} className={inputCls} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Default rent (₹)" hint="For anyone without their own rent"><input name="default_rent" inputMode="decimal" defaultValue={s.default_rent} className={inputCls} /></Field>
        <Field label="Rent month" hint="Rent added on the 25th is for…">
          <select name="rent_cycle" defaultValue={s.rent_cycle} className={inputCls}><option value="next">Next month</option><option value="current">Same month</option></select>
        </Field>
        <Field label="Rent, 15 days or less (₹)" hint="Stayed 7 to 15 days the month before"><input name="short_stay_rent" inputMode="decimal" defaultValue={s.short_stay_rent} className={inputCls} /></Field>
        <Field label="Rent, under a week (₹)" hint="Stayed 6 days or less the month before"><input name="very_short_stay_rent" inputMode="decimal" defaultValue={s.very_short_stay_rent} className={inputCls} /></Field>
        <Field label="Rent added on day"><input name="rent_day" type="number" min={1} max={28} defaultValue={s.rent_day} className={inputCls} /></Field>
        <Field label="Due by day"><input name="due_day" type="number" min={1} max={28} defaultValue={s.due_day} className={inputCls} /></Field>
        <Field label="Follow-up every (days)"><input name="followup_every_days" type="number" min={1} max={15} defaultValue={s.followup_every_days} className={inputCls} /></Field>
        <Field label="Split nudge every (days)"><input name="split_reminder_every_days" type="number" min={1} max={30} defaultValue={s.split_reminder_every_days} className={inputCls} /></Field>
      </div>
      <Field label="Approved claims are by default">
        <select name="reimbursement_default_settlement" defaultValue={s.reimbursement_default_settlement} className={inputCls}><option value="payout">Paid back separately</option><option value="rent">Taken off rent</option></select>
      </Field>
      <Field label="New shared expenses are settled">
        <select name="split_default_settlement" defaultValue={s.split_default_settlement} className={inputCls}><option value="direct">Directly between people</option><option value="rent">Through rent</option></select>
      </Field>
      <Field label="Auto-approve claims below ₹" hint="0 = the accounts team approves every claim"><input name="reimbursement_auto_approve_below" inputMode="decimal" defaultValue={s.reimbursement_auto_approve_below} className={inputCls} /></Field>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="email_reminders" defaultChecked={s.email_reminders} /> Also send rent reminders by email</label>
      <Field label="Reminder message" hint="You can use {name} {community} {cycle} {balance} {due_day}"><textarea name="rent_message" rows={3} defaultValue={s.rent_message} className={inputCls} /></Field>
      <Field label="Message on a promised pay date"><textarea name="promise_message" rows={2} defaultValue={s.promise_message} className={inputCls} /></Field>
      <Submit className="w-full">Save settings</Submit>
    </ActionForm>
  );
}

export function UpiForm({ a }: { a?: UpiAccount }) {
  return (
    <ActionForm action={saveUpiAction} reset={!a} className="space-y-2">
      {a && <input type="hidden" name="id" value={a.id} />}
      <div className="grid grid-cols-2 gap-2">
        <input name="label" required placeholder="Name, e.g. SBI temple" defaultValue={a?.label} className={inputCls} />
        <input name="upi_id" required placeholder="name@bank" defaultValue={a?.upi_id} className={inputCls} />
        <input name="payee_name" placeholder="Account holder name" defaultValue={a?.payee_name} className={inputCls} />
        <input name="bank" placeholder="Bank" defaultValue={a?.bank} className={inputCls} />
      </div>
      <div className="flex flex-wrap items-center gap-4 text-sm">
        <label className="flex items-center gap-2"><input type="checkbox" name="is_default" defaultChecked={a?.is_default} /> Default</label>
        {a && <label className="flex items-center gap-2"><input type="checkbox" name="active" defaultChecked={a.active} /> Active</label>}
        <Submit variant="plain" className="ml-auto">{a ? "Save" : "Add account"}</Submit>
      </div>
    </ActionForm>
  );
}
