"use client";

import { generateRentAction, runDailyAction } from "@/app/actions";
import { ActionForm, Submit } from "@/components/forms";

export function RunDaily() {
  return (
    <ActionForm action={runDailyAction} className="space-y-2">
      <p className="text-sm text-stone-600">Runs by itself every morning at about 9. Run it now to send today&apos;s reminders immediately (nobody gets two on one day).</p>
      <Submit variant="plain">Run today&apos;s reminders now</Submit>
    </ActionForm>
  );
}

export function GenerateRent({ cycle }: { cycle: string }) {
  return (
    <ActionForm action={generateRentAction} className="flex flex-wrap items-end gap-2">
      <label className="text-sm"><span className="mb-1 block text-stone-600">Month</span>
        <input name="cycle" type="month" defaultValue={cycle} className="rounded-xl border border-stone-300 px-3 py-2" /></label>
      <Submit variant="plain">Add rent now</Submit>
    </ActionForm>
  );
}
