import { requireServiceManager } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { niceDate, todayIST } from "@/lib/dates";
import { creditHistory } from "@/lib/services/covers";
import { helpers } from "@/lib/services/roster";
import { creditsAction, serviceSettingsAction } from "@/app/service-actions";
import { ActionForm, Submit } from "@/components/forms";
import { SheetButton } from "@/components/fx";
import { Card, Empty, Field, inputCls } from "@/components/ui";
import { ManageNav } from "../manage-nav";

export default async function ManageSettings() {
  await requireServiceManager();
  const [s, people, history] = await Promise.all([getSettings(), helpers(), creditHistory(undefined, 20)]);
  const holders = people.filter((p) => p.credits > 0).sort((a, b) => b.credits - a.credits);
  return (
    <>
      <ManageNav current="/services/manage/settings" sub="How services are shared out, and who earned credits." />
      <Card title="Credits" action={<SheetButton label="Give or use" title="Give or use credits">
        <ActionForm action={creditsAction}>
          <Field label="Who"><select name="member" required defaultValue="" className={inputCls}><option value="" disabled>Pick a person</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.credits})</option>)}</select></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Do what"><select name="op" className={inputCls}><option value="use">Use credits</option><option value="give">Give credits</option></select></Field>
            <Field label="How many"><input name="amount" type="number" min={1} max={1000} required className={inputCls} /></Field>
          </div>
          <Field label="What for"><input name="reason" required maxLength={200} className={inputCls} /></Field>
          <Submit className="w-full">Save</Submit>
        </ActionForm>
      </SheetButton>}>
        {holders.length === 0 ? <Empty>Nobody has credits yet. They come from covering for others.</Empty> : (
          <ul className="divide-y divide-stone-100 text-sm">{holders.map((p) => <li key={p.id} className="flex justify-between py-2"><span>{p.name}</span><b>{p.credits}</b></li>)}</ul>
        )}
        {history.length > 0 && (
          <details className="mt-3 text-sm"><summary className="cursor-pointer text-xs text-stone-500">Recent changes</summary>
            <ul className="mt-1 divide-y divide-stone-100">{history.map((c) => <li key={c.id} className="flex justify-between gap-3 py-2"><span>{c.name}<span className="block text-xs text-stone-500">{c.reason} · {niceDate(todayIST(c.created_at))}</span></span><b>{c.amount > 0 ? "+" : "−"}{Math.abs(c.amount)}</b></li>)}</ul></details>
        )}
      </Card>

      <Card title="Rules" className="mt-4">
        <ActionForm action={serviceSettingsAction} reset={false}>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Services a week, at most" hint="For anyone without their own number"><input name="service_weekly_max" type="number" min={0} max={21} required defaultValue={s.service_weekly_max} className={inputCls} /></Field>
            <Field label="Credits for covering"><input name="service_cover_credits" type="number" min={0} max={100} required defaultValue={s.service_cover_credits} className={inputCls} /></Field>
            <Field label="Remind before (minutes)"><input name="service_remind_minutes" type="number" min={5} max={180} step={5} required defaultValue={s.service_remind_minutes} className={inputCls} /></Field>
            <Field label="Draft next week on">
              <select name="service_plan_day" defaultValue={s.service_plan_day} className={inputCls}>
                {["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Never"].map((d, i) => <option key={d} value={i}>{d}</option>)}
              </select>
            </Field>
          </div>
          <Field label="When there aren't enough people">
            <select name="service_shortage" defaultValue={s.service_shortage} className={inputCls}><option value="gap">Leave it empty for a manager to fill</option><option value="extra">Give people more than the usual limit</option></select>
          </Field>
          <Field label="When someone offers to cover">
            <select name="service_cover_approval" defaultValue={String(s.service_cover_approval)} className={inputCls}><option value="false">The first to accept gets it</option><option value="true">A manager approves it</option></select>
          </Field>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="service_auto_publish" defaultChecked={s.service_auto_publish} /> Publish the drafted plan without a check</label>
          <Submit className="w-full">Save</Submit>
        </ActionForm>
      </Card>
    </>
  );
}
