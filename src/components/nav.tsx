"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { haptic } from "./fx";

const TABS = [
  { href: "/", label: "Home", icon: "M3 10.5 12 3l9 7.5V21a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" },
  { href: "/services", label: "Services", icon: "M7 3v3M17 3v3M4 6h16v15H4zM4 10h16M9 15l2 2 4-4" },
  { href: "/splits", label: "Splits", icon: "M8 7a3 3 0 1 0 0 .01M16 9a3 3 0 1 0 0 .01M2 20a6 6 0 0 1 12 0M12.5 15.5A6 6 0 0 1 22 20" },
  { href: "/claims", label: "Claims", icon: "M6 2h9l5 5v15H6zM14 2v6h6M9 13h6M9 17h6" },
];
const ADMIN = { href: "/admin", label: "Admin", icon: "M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7z" };

/** Alerts, at the top right of every page. Scrolls away with the page. */
export function AlertsBell({ unread }: { unread: number }) {
  const path = usePathname();
  // On Home it sits on the dark header, beside the profile picture.
  const place = path === "/" ? "right-14 top-[max(0.25rem,calc(env(safe-area-inset-top)-1rem))] text-white bg-white/15"
    : `right-0 -top-1 border ${path === "/alerts" ? "border-peacock-700 bg-peacock-700 text-white" : "border-white/80 bg-white/85 text-peacock-700 shadow-[0_2px_12px_-4px_rgb(28_39_64/0.25)]"}`;
  return (
    <Link href="/alerts" onClick={() => haptic(8)} aria-label={unread ? `Alerts, ${unread} new` : "Alerts"} className={`press absolute z-10 flex h-10 w-10 items-center justify-center rounded-full ${place}`}>
      <svg viewBox="0 0 24 24" className="h-[22px] w-[22px]" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10 21a2 2 0 0 0 4 0" /></svg>
      {unread > 0 && path !== "/alerts" && <span className="absolute -right-0.5 -top-0.5 min-w-[18px] rounded-full bg-saffron-600 px-1 text-center text-[10px] font-bold leading-[18px] text-white">{unread > 9 ? "9+" : unread}</span>}
    </Link>
  );
}

export function BottomNav({ isAdmin, adminCount }: { isAdmin: boolean; adminCount: number }) {
  const path = usePathname();
  const tabs = isAdmin ? [...TABS, ADMIN] : TABS;
  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <ul className="glass mx-auto flex max-w-md items-center rounded-[26px] border border-white/60 p-1.5 shadow-[0_10px_40px_-10px_rgb(28_39_64/0.45)]">
        {tabs.map((t) => {
          const active = t.href === "/" ? path === "/" || path === "/pay" : path.startsWith(t.href);
          const badge = t.href === "/admin" ? adminCount : 0;
          return (
            <li key={t.href} className="relative flex-1">
              <Link href={t.href} onClick={() => haptic(8)} className={`press relative flex flex-col items-center gap-0.5 rounded-[20px] py-2 text-[11px] ${active ? "font-semibold text-white" : "text-stone-500"}`}>
                {active && <span className="absolute inset-0 rounded-[20px] bg-gradient-to-br from-peacock-700 to-peacock-600 shadow-md" />}
                <svg viewBox="0 0 24 24" className="relative h-[22px] w-[22px]" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round"><path d={t.icon} /></svg>
                <span className="relative">{t.label}</span>
                {badge > 0 && <span className="absolute right-[calc(50%-22px)] top-0.5 min-w-[18px] rounded-full bg-saffron-600 px-1 text-center text-[10px] font-bold leading-[18px] text-white ring-2 ring-white">{badge > 9 ? "9+" : badge}</span>}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
