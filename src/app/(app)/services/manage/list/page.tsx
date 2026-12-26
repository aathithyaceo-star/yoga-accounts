import { requireServiceManager } from "@/lib/auth";
import { DAY_NAMES, niceTime } from "@/lib/dates";
import { listServices, type Service } from "@/lib/services/roster";
import { saveServiceAction } from "@/app/service-actions";
import { ActionForm, Submit } from "@/components/forms";
import { SheetButton } from "@/components/fx";
import { Badge, Card, Field, inputCls } from "@/components/ui";
import { ManageNav } from "../manage-nav";

export default async function ManageList() {
  await requireServiceManager();
  const services = await listServices(true);
  const turns = services.filter((v) => v.active).reduce((t, v) => t + v.days.length * v.people + (v.days.includes(0) && v.sunday_people ? v.sunday_people - v.people : 0), 0);
  return (
    <>
      <ManageNav current="/services/manage/list" sub={`${turns} turns to fill each week.`} />
      <Card title="Services" action={<SheetButton label="Add service" title="New service"><ServiceForm /></SheetButton>}>
        <ul className="divide-y divide-stone-100 text-sm">
          {services.map((v) => (
            <li key={v.id} className="flex items-center justify-between gap-3 py-2.5">
              <span className={v.active ? "" : "text-stone-400"}>
                <span className="block font-medium">{v.name}</span>
                <span className="block text-xs text-stone-500">{v.days.length === 7 ? "Every day" : v.days.map((d) => DAY_NAMES[d]).join(", ")} · {v.start_time ? niceTime(v.start_time) : <span className="text-amber-700">no time set</span>} · {v.people} {v.people === 1 ? "person" : "people"}{v.sunday_people && v.sunday_people !== v.people ? `, ${v.sunday_people} on Sundays` : ""}</span>
              </span>
              <span className="flex shrink-0 items-center gap-2">{!v.active && <Badge>Off</Badge>}<SheetButton label="Edit" title={v.name}><ServiceForm v={v} /></SheetButton></span>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}

function ServiceForm({ v }: { v?: Service }) {
  return (
    <ActionForm action={saveServiceAction} reset={!v}>
      {v && <input type="hidden" name="id" value={v.id} />}
      <Field label="Name"><input name="name" required maxLength={80} defaultValue={v?.name} className={inputCls} /></Field>
      <fieldset>
        <legend className="mb-1 text-sm font-medium text-stone-700">Days</legend>
        <div className="grid grid-cols-7 gap-1">
          {[1, 2, 3, 4, 5, 6, 0].map((d) => (
            <label key={d} className="flex cursor-pointer flex-col items-center rounded-xl border border-stone-300 bg-white py-2 text-xs has-checked:border-peacock-700 has-checked:bg-peacock-700 has-checked:text-white">
              <input type="checkbox" name="days" value={d} defaultChecked={v ? v.days.includes(d) : true} className="sr-only" />{DAY_NAMES[d]}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Starts at"><input name="start_time" type="time" defaultValue={v?.start_time?.slice(0, 5) ?? ""} className={inputCls} /></Field>
        <Field label="Minutes"><input name="minutes" type="number" min={5} max={600} required defaultValue={v?.minutes ?? 30} className={inputCls} /></Field>
        <Field label="People needed"><input name="people" type="number" min={1} max={20} required defaultValue={v?.people ?? 1} className={inputCls} /></Field>
        <Field label="On Sundays" hint="Empty = same as other days"><input name="sunday_people" type="number" min={1} max={20} defaultValue={v?.sunday_people ?? ""} className={inputCls} /></Field>
      </div>
      {v && <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="active" defaultChecked={v.active} /> In use</label>}
      {v && <p className="text-xs text-stone-500">A new time applies right away and people are told. New days or people count from the next plan.</p>}
      <Submit className="w-full">Save</Submit>
    </ActionForm>
  );
}
