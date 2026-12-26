import Link from "next/link";
import { PageTitle } from "@/components/ui";

const LINKS = [["/services/manage", "Plan"], ["/services/manage/residents", "Residents"], ["/services/manage/list", "Services"], ["/services/manage/settings", "Rules and credits"]] as const;

export function ManageNav({ current, sub }: { current: (typeof LINKS)[number][0]; sub: string }) {
  return (
    <>
      <PageTitle sub={sub}>Manage services</PageTitle>
      <nav className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1">
        {LINKS.map(([href, label]) => <Link key={href} href={href} className={`whitespace-nowrap rounded-full px-3 py-1.5 text-sm ${current === href ? "bg-peacock-800 text-white shadow-md" : "border border-stone-300 bg-white text-stone-700"}`}>{label}</Link>)}
      </nav>
    </>
  );
}
