import { requireUser } from "@/lib/auth";
import { unreadCount } from "@/lib/services/members";
import { adminCounts } from "./admin/counts";
import { AlertsBell, BottomNav } from "@/components/nav";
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
      ? adminCounts().then((c) => Object.values(c).reduce((t, n) => t + n, 0))
      : Promise.resolve(0),
    vapidKeys().then((k) => k.publicKey).catch((e) => { console.error(e); return ""; }), // read once per server, then remembered
  ]);
  return (
    <ToastProvider>
      {/* No page-change animation (React ViewTransition) on purpose: while one runs the browser shows a still
          picture of the page that ignores taps, and on Android phones it made the whole app feel frozen.
          Sections still fade in with .animate-rise. */}
      <main className="mx-auto max-w-xl px-4 pb-32 pt-[max(1rem,env(safe-area-inset-top))]"><InstallBanner /><div className="relative flow-root"><AlertsBell unread={unread} />{children}</div></main>
      <BottomNav isAdmin={user.is_admin} adminCount={adminCount} />
      <PushByDefault publicKey={pushKey} />
      <DiagRecorder />
    </ToastProvider>
  );
}
