"use client";

import { useState } from "react";
import type { ActionState } from "@/app/actions";
import { ActionForm, Submit } from "./forms";
import { Field, inputCls } from "./ui";

export function LeaveForm({ action, today, people }: { action: (p: ActionState, f: FormData) => Promise<ActionState>; today: string; people?: { id: string; name: string }[] }) {
  const [openEnded, setOpenEnded] = useState(false);
  const [from, setFrom] = useState(today);
  return (
    <ActionForm action={action} reset={false}>
      {people && (
        <Field label="Who">
          <select name="member" required defaultValue="" className={inputCls}><option value="" disabled>Pick a person</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
        </Field>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Field label="First day away"><input name="from" type="date" required min={today} value={from} onChange={(e) => setFrom(e.target.value)} className={inputCls} /></Field>
        {!openEnded && <Field label="Last day away"><input name="to" type="date" required min={from || today} className={inputCls} /></Field>}
      </div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="open_ended" checked={openEnded} onChange={(e) => setOpenEnded(e.target.checked)} /> Return date not known yet</label>
      <Field label="Note (optional)"><input name="note" maxLength={300} className={inputCls} /></Field>
      <p className="text-xs text-stone-500">Services already planned for those days are offered to the others.</p>
      <Submit className="w-full">Save</Submit>
    </ActionForm>
  );
}
