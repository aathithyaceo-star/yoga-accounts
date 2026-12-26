"use client";

import { decideSignupAction } from "@/app/actions";
import { ActionForm, Submit } from "@/components/forms";
import { Field, inputCls } from "@/components/ui";
import { prettyPhone } from "@/lib/phone";
import type { FormerMember, SignupRequest } from "@/lib/services/signups";

export function SignupCard({ r, defaultRent }: { r: SignupRequest & { former: FormerMember[] }; defaultRent: number }) {
  const text = `Hare Krishna ${r.name.split(" ")[0]}, did you just sign up for YOGA Accounts with ${r.email}? Please reply yes so we can approve it.`;
  const sameEmail = r.former.find((m) => m.sameEmail);
  return (
    <>
      <p className="font-semibold">{r.name}</p>
      <p className="break-all text-sm text-stone-600">{prettyPhone(r.phone)}<br />{r.email}</p>
      <a href={`https://wa.me/${r.phone.replace(/\D/g, "")}?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer" className="mt-2 inline-block rounded-xl bg-emerald-600 px-3 py-2 text-sm font-semibold text-white">Check on WhatsApp</a>
      <p className="mt-1 text-xs text-stone-500">Their email is confirmed. The number isn&apos;t until they reply to you.</p>
      <ActionForm action={decideSignupAction} reset={false} className="mt-3 space-y-3">
        <input type="hidden" name="id" value={r.id} />
        {sameEmail ? (
          <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">{sameEmail.name} lived here before with this email. Approving brings back their account and history.</p>
        ) : r.former.length > 0 && (
          <Field label="Same person as before?" hint="Someone who left had this number.">
            <select name="former_id" defaultValue={r.former[0].id} className={inputCls}>
              {r.former.map((m) => <option key={m.id} value={m.id}>Bring back {m.name} ({m.email})</option>)}
              <option value="">No, a new person</option>
            </select>
          </Field>
        )}
        <Field label="Monthly rent (₹)" hint={`Empty = default ₹${defaultRent.toLocaleString("en-IN")}`}><input name="rent" inputMode="decimal" className={inputCls} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Submit variant="danger" name="decision" value="reject">Decline</Submit>
          <Submit name="decision" value="approve">Approve</Submit>
        </div>
      </ActionForm>
    </>
  );
}
