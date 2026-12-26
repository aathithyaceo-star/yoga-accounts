import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { listMembers, upiAccounts } from "@/lib/services/members";
import { getSettings } from "@/lib/settings";
import { Badge, Card, Money, PageTitle } from "@/components/ui";
import { AdminNav } from "../admin-nav";
import { adminCounts } from "../counts";
import { MemberForm } from "./member-form";
import { SignupCard } from "./signup-card";
import { pendingSignups } from "@/lib/services/signups";

export default async function AdminMembers() {
  await requireAdmin();
  const [people, accounts, s, counts, signups] = await Promise.all([listMembers(true), upiAccounts(), getSettings(), adminCounts(), pendingSignups()]);
  return (
    <>
      <PageTitle sub={`${people.filter((p) => p.active && p.is_resident).length} residents`}>People</PageTitle>
      <AdminNav current="/admin/members" counts={counts} />
      {signups.length > 0 && (
        <Card title="New sign-ups" className="mb-4">
          <ul className="divide-y divide-stone-100">
            {signups.map((r) => <li key={r.id} className="py-3 first:pt-0 last:pb-0"><SignupCard r={r} defaultRent={s.default_rent} /></li>)}
          </ul>
        </Card>
      )}
      <details className="mb-4 rounded-2xl border border-white/80 bg-white/85 backdrop-blur-sm p-4 shadow-[0_2px_12px_-4px_rgb(28_39_64/0.12)]">
        <summary className="cursor-pointer font-semibold">+ Add a person</summary>
        <div className="mt-3"><MemberForm accounts={accounts} defaultRent={s.default_rent} /></div>
      </details>
      <Card>
        <ul className="divide-y divide-stone-100 text-sm">
          {people.map((p) => (
            <li key={p.id}>
              <Link href={`/admin/members/${p.id}`} className={`flex items-center justify-between gap-2 py-2.5 ${p.active ? "" : "opacity-50"}`}>
                <span>
                  {p.name}{" "}
                  {p.is_admin && <Badge tone="blue">Accounts</Badge>}{" "}
                  {!p.is_resident && <Badge>Not resident</Badge>}{" "}
                  {!p.active && <Badge>Left</Badge>}
                  <span className="block text-xs text-stone-500">{p.is_resident ? `Rent ₹${(p.rent ?? s.default_rent).toLocaleString("en-IN")}${p.rent === null ? " (default)" : ""}` : p.email}</span>
                </span>
                {p.is_resident && <Money value={p.balance} className={p.balance > 0 ? "font-medium text-saffron-700" : "text-stone-500"} />}
              </Link>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}
