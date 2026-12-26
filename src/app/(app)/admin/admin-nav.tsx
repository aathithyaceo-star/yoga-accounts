import Link from "next/link";

const LINKS = [
  ["/admin", "Overview"], ["/admin/payments", "Payments"], ["/admin/claims", "Claims"], ["/admin/rent-requests", "Lower rent"], ["/admin/members", "People"], ["/services/manage", "Services"], ["/admin/settings", "Settings"], ["/admin/diagnostics", "Diagnostics"],
] as const;

export function AdminNav({ current, counts = {} }: { current: string; counts?: Record<string, number> }) {
  return (
    <nav className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1">
      {LINKS.map(([href, label]) => (
        <Link key={href} href={href} className={`whitespace-nowrap rounded-full px-3 py-1.5 text-sm ${current === href ? "bg-peacock-800 text-white shadow-md" : "border border-stone-300 bg-white text-stone-700"}`}>
          {label}{counts[href] ? <span className="ml-1 rounded-full bg-saffron-600 px-1.5 text-xs text-white">{counts[href]}</span> : null}
        </Link>
      ))}
    </nav>
  );
}
