import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { markAllRead, notificationsFor } from "@/lib/services/members";
import { markReadAction } from "@/app/actions";
import { PushSetup } from "@/components/push";
import { vapidKeys } from "@/lib/push";
import { Card, Empty, PageTitle } from "@/components/ui";

export default async function AlertsPage() {
  const user = await requireUser();
  const list = await notificationsFor(user.id);
  const unread = new Set(list.filter((n) => !n.read_at).map((n) => n.id));
  if (unread.size) await markAllRead(user.id); // seen now; the badge clears on the next page
  const fmt = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  return (
    <>
      <PageTitle>Alerts</PageTitle>
      <Card title="Phone notifications"><PushSetup publicKey={(await vapidKeys()).publicKey} /></Card>
      <Card title="Recent" className="mt-4" action={unread.size ? <form action={markReadAction}><button className="text-xs text-stone-500 underline">Mark all read</button></form> : null}>
        {list.length === 0 ? <Empty>No alerts yet.</Empty> : (
          <ul className="divide-y divide-stone-100">
            {list.map((n) => (
              <li key={n.id}>
                <Link href={n.url || "/"} className="block py-2.5">
                  <p className={`text-sm ${unread.has(n.id) ? "font-semibold" : ""}`}>{n.title}</p>
                  {n.body && <p className="whitespace-pre-line text-sm text-stone-600">{n.body}</p>}
                  <p className="text-xs text-stone-400">{fmt.format(n.created_at)}</p>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
