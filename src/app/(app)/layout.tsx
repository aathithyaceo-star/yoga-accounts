import { requireUser } from "@/lib/auth";
import { unreadCount } from "@/lib/services/members";
import { db } from "@/lib/db";
import { BottomNav } from "@/components/nav";
import { RegisterServiceWorker } from "@/components/push";
import { InstallBanner } from "@/components/install";
import { DiagRecorder } from "@/components/diag";
import { ToastProvider } from "@/components/fx";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await requireUser();
  // Both counts at once, so each tap waits for one database round trip instead of two.
  const [unread, adminCount] = await Promise.all([
    unreadCount(user.id),
    user.is_admin
      ? db()<{ n: number }[]>`select (select count(*) from payments where status = 'pending') + (select count(*) from reimbursements where status = 'pending') as n`.then(([r]) => Number(r.n))
      : Promise.resolve(0),
  ]);
  return (
    <ToastProvider>
      {/* No page-change animation (React ViewTransition) on purpose: while one runs the browser shows a still
          picture of the page that ignores taps, and on Android phones it made the whole app feel frozen.
          Sections still fade in with .animate-rise. */}
      <main className="mx-auto max-w-xl px-4 pb-32 pt-[max(1rem,env(safe-area-inset-top))]"><InstallBanner />{children}</main>
      <BottomNav unread={unread} isAdmin={user.is_admin} adminCount={adminCount} />
      <RegisterServiceWorker />
      <DiagRecorder />
    </ToastProvider>
  );
}
