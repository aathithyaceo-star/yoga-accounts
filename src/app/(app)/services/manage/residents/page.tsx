import { requireServiceManager } from "@/lib/auth";
import { addDays, todayIST, weekStart } from "@/lib/dates";
import { getSettings } from "@/lib/settings";
import { helpers, listServices } from "@/lib/services/roster";
import { residentTableAction } from "@/app/service-actions";
import { ActionForm, Submit } from "@/components/forms";
import { Card, Empty } from "@/components/ui";
import { ManageNav } from "../manage-nav";

const RANK = ["1st", "2nd", "3rd"];

export default async function ManageResidents() {
  await requireServiceManager();
  const [people, services, s] = await Promise.all([helpers(addDays(weekStart(todayIST()), 7)), listServices(), getSettings()]);
  return (
    <>
      <ManageNav current="/services/manage/residents" sub="How many services each person gets, and which ones they can do." />
      <Card className="!bg-white">
        {people.length === 0 || services.length === 0 ? <Empty>Add residents and services first.</Empty> : (
          <ActionForm action={residentTableAction} reset={false}>
            <p className="text-sm text-stone-600">Leave the number empty for the usual {s.service_weekly_max} a week. Untick what someone can&apos;t do. 1st, 2nd and 3rd are their own choices.</p>
            {services.map((v) => <input key={v.id} type="hidden" name="service" value={v.id} />)}
            <div className="-mx-4 overflow-x-auto px-4">
              <table className="border-separate border-spacing-0 text-xs">
                <thead>
                  <tr className="align-bottom">
                    <th className="sticky left-0 z-10 bg-white pb-2 pr-2 text-left font-semibold text-stone-500">Resident</th>
                    <th className="px-2 pb-2 text-left font-semibold text-stone-500">A week</th>
                    {services.map((v) => <th key={v.id} className="w-[76px] min-w-[76px] px-1 pb-2 text-center font-medium text-stone-600">{v.name}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {people.map((p) => (
                    <tr key={p.id}>
                      <th scope="row" className="sticky left-0 z-10 w-[104px] min-w-[104px] border-t border-stone-100 bg-white py-1.5 pr-2 text-left text-sm font-medium">
                        <input type="hidden" name="person" value={p.id} /><span className="block max-w-[104px] truncate">{p.name}</span>
                        <span className="block text-xs font-normal text-stone-500">{Object.values(p.recent).reduce((a, b) => a + b, 0)} in 4 weeks</span>
                      </th>
                      <td className="border-t border-stone-100 px-2"><input name={`max_${p.id}`} type="number" inputMode="numeric" min={0} max={21} defaultValue={p.service_max ?? ""} placeholder={String(s.service_weekly_max)} aria-label={`Services a week for ${p.name}`} className="w-14 rounded-lg border border-stone-300 px-2 py-1.5 text-base" /></td>
                      {services.map((v) => (
                        <td key={v.id} className="border-t border-stone-100 text-center">
                          <label className="flex flex-col items-center gap-0.5 py-1.5">
                            <input type="checkbox" name={`can_${p.id}`} value={v.id} defaultChecked={!p.cannot.includes(v.id)} aria-label={`${p.name} can do ${v.name}`} className="h-5 w-5 accent-[#3a4c6e]" />
                            <span className="h-3 text-[10px] font-semibold leading-3 text-saffron-700">{RANK[p.prefs.indexOf(v.id)]}</span>
                          </label>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-stone-500">Changes count from the next plan you make.</p>
            <Submit className="w-full">Save</Submit>
          </ActionForm>
        )}
      </Card>
    </>
  );
}
