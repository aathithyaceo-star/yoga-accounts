import { requireUser } from "@/lib/auth";
import { unreadCount } from "@/lib/services/members";
import { db } from "@/lib/db";
import { BottomNav } from "@/components/nav";
import { PushByDefault } from "@/components/push";
import { vapidKeys } from "@/lib/push";
import { InstallBanner } from "@/components/install";
import { DiagRecorder } from "@/components/diag";
import { ToastProvider } from "@/components/fx";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await requireUser();
  // Everything at once, so each tap waits for one database round trip instead of two.
  const [unread, adminCount, pushKey] = await Promise.all([
    unreadCount(user.id),
    user.is_admin
      ? db()<{ n: number }[]>`select (select count(*) from payments where status = 'pending') + (select count(*) from reimbursements where status = 'pending') as n`.then(([r]) => Number(r.n))
      : Promise.resolve(0),
    vapidKeys().then((k) => k.publicKey).catch((e) => { console.error(e); return ""; }), // read once per server, then remembered
  ]);
  return (
    <ToastProvider>
      {/* No page-change animation (React ViewTransition) on purpose: while one runs the browser shows a still
          picture of the page that ignores taps, and on Android phones it made the whole app feel frozen.
          Sections still fade in with .animate-rise. */}
      <main className="mx-auto max-w-xl px-4 pb-32 pt-[max(1rem,env(safe-area-inset-top))]"><InstallBanner />{children}</main>
      <BottomNav unread={unread} isAdmin={user.is_admin} adminCount={adminCount} />
      <PushByDefault publicKey={pushKey} />
      <DiagRecorder />
    </ToastProvider>
  );
}
