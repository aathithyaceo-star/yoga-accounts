import { requireAdmin } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { upiAccounts } from "@/lib/services/members";
import { Card, PageTitle } from "@/components/ui";
import { AdminNav } from "../admin-nav";
import { adminCounts } from "../counts";
import { SettingsForm, UpiForm } from "./settings-forms";

export default async function AdminSettings() {
  await requireAdmin();
  const [s, accounts, counts] = await Promise.all([getSettings(), upiAccounts(false), adminCounts()]);
  return (
    <>
      <PageTitle>Settings</PageTitle>
      <AdminNav current="/admin/settings" counts={counts} />
      <Card title="UPI accounts">
        <div className="space-y-4">
          {accounts.map((a) => <div key={a.id} className="border-b border-stone-100 pb-4"><UpiForm a={a} /></div>)}
          <UpiForm />
        </div>
      </Card>
      <Card title="Rent and reminders" className="mt-4"><SettingsForm s={s} /></Card>
    </>
  );
}
