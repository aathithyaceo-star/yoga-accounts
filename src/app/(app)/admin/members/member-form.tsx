"use client";

import { saveMemberAction } from "@/app/actions";
import { ActionForm, Submit } from "@/components/forms";
import { Field, inputCls } from "@/components/ui";
import type { Member, UpiAccount } from "@/lib/services/members";

export function MemberForm({ m, accounts, defaultRent }: { m?: Member; accounts: UpiAccount[]; defaultRent: number }) {
  return (
    <ActionForm action={saveMemberAction} reset={!m}>
      {m && <input type="hidden" name="id" value={m.id} />}
      <Field label="Name"><input name="name" required defaultValue={m?.name} className={inputCls} /></Field>
      <Field label="Google email" hint="They log in with a code sent to this email."><input name="email" type="email" required defaultValue={m?.email} className={inputCls} /></Field>
      <Field label="WhatsApp number"><input name="phone" type="tel" defaultValue={m?.phone} className={inputCls} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Monthly rent (₹)" hint={`Empty = default ₹${defaultRent.toLocaleString("en-IN")}`}><input name="rent" inputMode="decimal" defaultValue={m?.rent ?? ""} className={inputCls} /></Field>
        <Field label="Joined on"><input name="joined_on" type="date" defaultValue={m?.joined_on ?? ""} className={inputCls} /></Field>
      </div>
      <Field label="Pays into" hint="Which UPI account their Pay button opens.">
        <select name="upi_account_id" defaultValue={m?.upi_account_id ?? ""} className={inputCls}>
          <option value="">Default account</option>
          {accounts.map((a) => <option key={a.id} value={a.id}>{a.label} ({a.upi_id})</option>)}
        </select>
      </Field>
      <div className="flex flex-wrap gap-4 text-sm">
        <label className="flex items-center gap-2"><input type="checkbox" name="is_resident" defaultChecked={m ? m.is_resident : true} /> Resident (pays rent)</label>
        <label className="flex items-center gap-2"><input type="checkbox" name="is_admin" defaultChecked={m?.is_admin} /> Accounts team</label>
        <label className="flex items-center gap-2"><input type="checkbox" name="is_service_manager" defaultChecked={m?.is_service_manager} /> Service manager (plans services, sees no money)</label>
        {m && <label className="flex items-center gap-2"><input type="checkbox" name="active" defaultChecked={m.active} /> Active</label>}
      </div>
      <Submit className="w-full">{m ? "Save" : "Add person"}</Submit>
    </ActionForm>
  );
}
