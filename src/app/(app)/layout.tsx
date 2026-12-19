import { ViewTransition } from "react";
import { requireUser } from "@/lib/auth";
import { unreadCount } from "@/lib/services/members";
import { db } from "@/lib/db";
import { BottomNav } from "@/components/nav";
import { RegisterServiceWorker } from "@/components/push";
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
      <ViewTransition enter="page-in" exit="page-out" default="none">
        <main className="mx-auto max-w-xl px-4 pb-32 pt-[max(1rem,env(safe-area-inset-top))]">{children}</main>
      </ViewTransition>
      <BottomNav unread={unread} isAdmin={user.is_admin} adminCount={adminCount} />
      <RegisterServiceWorker />
    </ToastProvider>
  );
}
