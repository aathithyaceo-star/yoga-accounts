import { requireAdmin } from "@/lib/auth";
import { recentDiag } from "@/lib/diag";
import { Card, Empty, PageTitle } from "@/components/ui";
import { AdminNav } from "../admin-nav";
import { adminCounts } from "../counts";

const LABELS: Record<string, string> = {
  "stall": "Screen didn't respond",
  "slow-load": "Page slow to load",
  "slow-save": "Save slow",
  "js-error": "Error on the phone",
  "error-screen": "\"Something didn't load\" shown",
  "server-error": "Server error",
};

/** What the freeze recorder caught on people's phones and on the server, newest first. */
export default async function Diagnostics() {
  await requireAdmin();
  const [events, counts] = await Promise.all([recentDiag(), adminCounts()]);
  const fmt = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", second: "2-digit" });
  return (
    <>
      <PageTitle sub="Freezes, slow pages and errors, newest first">Diagnostics</PageTitle>
      <AdminNav current="/admin/diagnostics" counts={counts} />
      <Card>
        {events.length === 0 ? <Empty>Nothing recorded yet.</Empty> : (
          <ul className="divide-y divide-stone-100 text-sm">
            {events.map((e) => (
              <li key={e.id} className="py-2">
                <p className="flex justify-between gap-2">
                  <span className="font-medium">{LABELS[e.kind] ?? e.kind}{e.ms ? ` · ${(e.ms / 1000).toFixed(1)} s` : ""}</span>
                  <span className="shrink-0 text-xs text-stone-500">{fmt.format(e.at)}</span>
                </p>
                <p className="text-xs text-stone-600">{[e.name, e.page, e.detail].filter(Boolean).join(" · ")}</p>
                {e.ua && <p className="truncate text-[11px] text-stone-400">{e.ua}</p>}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
