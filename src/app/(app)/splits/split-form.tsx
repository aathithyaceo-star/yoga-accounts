"use client";

import { useState } from "react";
import { createSplitAction } from "@/app/actions";
import { ActionForm, Submit } from "@/components/forms";
import { Field, inputCls } from "@/components/ui";

type P = { id: string; name: string };

export function SplitForm({ me, people, today, isAdmin }: { me: string; people: P[]; today: string; isAdmin: boolean }) {
  const [mode, setMode] = useState<"equal" | "exact" | "shares">("equal");
  const [picked, setPicked] = useState<string[]>([me]);
  const [payer, setPayer] = useState(me);
  const [total, setTotal] = useState("");
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const each = picked.length && Number(total) > 0 ? (Number(total) / picked.length).toFixed(2) : "";
  return (
    <ActionForm action={createSplitAction}>
      <Field label="What was it for?"><input name="description" required placeholder="e.g. Cab to temple" className={inputCls} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Total (₹)"><input name="total" inputMode="decimal" required value={total} onChange={(e) => setTotal(e.target.value)} className={inputCls} /></Field>
        <Field label="Date"><input name="spent_on" type="date" defaultValue={today} max={today} className={inputCls} /></Field>
      </div>
      {isAdmin && (
        <Field label="Who paid?">
          <select name="payer_id" value={payer} onChange={(e) => setPayer(e.target.value)} className={inputCls}>
            {people.map((p) => <option key={p.id} value={p.id}>{p.id === me ? `${p.name} (me)` : p.name}</option>)}
          </select>
        </Field>
      )}
      <div>
        <p className="mb-1 text-sm font-medium text-stone-700">Split</p>
        <div className="flex rounded-xl bg-stone-100 p-1 text-sm">
          {(["equal", "exact", "shares"] as const).map((m) => (
            <button type="button" key={m} onClick={() => setMode(m)} className={`flex-1 rounded-lg py-1.5 ${mode === m ? "bg-white font-semibold shadow-sm" : "text-stone-600"}`}>
              {m === "equal" ? "Equally" : m === "exact" ? "By amount" : "By shares"}
            </button>
          ))}
        </div>
        <input type="hidden" name="mode" value={mode} />
      </div>
      <div>
        <p className="mb-1 text-sm font-medium text-stone-700">Between ({picked.length} picked{mode === "equal" && each ? `, ₹${each} each` : ""})</p>
        <ul className="max-h-72 divide-y divide-stone-100 overflow-y-auto rounded-xl border border-stone-200">
          {people.map((p) => (
            <li key={p.id} className="flex items-center gap-3 px-3 py-2 text-sm">
              <label className="flex flex-1 items-center gap-2">
                <input type="checkbox" name="people" value={p.id} checked={picked.includes(p.id)} onChange={() => toggle(p.id)} />
                {p.name}{p.id === me ? " (me)" : ""}{p.id === payer ? " · paid" : ""}
              </label>
              {mode !== "equal" && picked.includes(p.id) && (
                <input name={`value_${p.id}`} inputMode="decimal" placeholder={mode === "exact" ? "₹" : "shares"} defaultValue={mode === "shares" ? "1" : ""} className="w-24 rounded-lg border border-stone-300 px-2 py-1 text-right" />
              )}
            </li>
          ))}
        </ul>
      </div>
      <Submit className="w-full">Add shared expense</Submit>
    </ActionForm>
  );
}
