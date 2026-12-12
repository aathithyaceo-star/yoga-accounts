import { requireUser } from "@/lib/auth";
import { balancesWithOthers, splitsFor } from "@/lib/services/splits";
import { residents } from "@/lib/services/members";
import { niceDate, todayIST } from "@/lib/dates";
import { shareAction } from "@/app/actions";
import { Badge, Card, Empty, Money, PageTitle } from "@/components/ui";
import { ConfirmButton } from "@/components/forms";
import { Avatar, SheetLauncher } from "@/components/fx";
import { SplitForm } from "./split-form";

const STATUS: Record<string, { label: string; tone: "amber" | "green" | "blue" | "stone" }> = {
  open: { label: "Unpaid", tone: "amber" }, marked_paid: { label: "Says paid", tone: "blue" },
  settled: { label: "Settled", tone: "green" }, via_rent: { label: "With rent", tone: "green" }, self: { label: "Paid", tone: "stone" },
};

export default async function SplitsPage() {
  const user = await requireUser();
  const [mine, list, people] = await Promise.all([balancesWithOthers(user.id), splitsFor(user.id), residents()]);
  return (
    <>
      <PageTitle sub="Shared costs between residents, like a cab.">Shared expenses</PageTitle>
      <Card title="Balances">
        {mine.iOwe.length + mine.owedToMe.length === 0 ? <Empty>You&apos;re all settled up.</Empty> : (
          <ul className="space-y-3 text-sm">
            {mine.iOwe.map((x) => <li key={x.id} className="flex items-center gap-3"><Avatar name={x.name} size={34} /><span className="flex-1">You owe <b>{x.name}</b></span><Money value={x.amount} className="font-semibold text-saffron-700" /></li>)}
            {mine.owedToMe.map((x) => <li key={x.id} className="flex items-center gap-3"><Avatar name={x.name} size={34} /><span className="flex-1"><b>{x.name}</b> owes you</span><Money value={x.amount} className="font-semibold text-emerald-700" /></li>)}
          </ul>
        )}
      </Card>

      <SheetLauncher label="Split a bill" title="Split a bill">
        <SplitForm me={user.id} people={people.some((p) => p.id === user.id) ? people : [{ id: user.id, name: user.name }, ...people]} today={todayIST()} isAdmin={user.is_admin} />
      </SheetLauncher>

      <h2 className="mb-2 mt-6 px-1 text-lg text-peacock-800">Recent</h2>
      {list.length === 0 ? <Empty>No shared expenses yet.</Empty> : (
        <div className="space-y-3">
          {list.map((s) => {
            const iPaid = s.payer_id === user.id;
            return (
              <Card key={s.id}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-medium">{s.description}</p>
                    <p className="text-xs text-stone-500">{iPaid ? "You" : s.payer_name} paid <Money value={s.total} /> · {niceDate(s.spent_on)}</p>
                  </div>
                  {(iPaid || s.created_by === user.id || user.is_admin) && (
                    <form action={shareAction}><input type="hidden" name="op" value="cancel" /><input type="hidden" name="id" value={s.id} />
                      <ConfirmButton message="Delete this shared expense?" className="text-xs text-stone-400 underline">Delete</ConfirmButton></form>
                  )}
                </div>
                <ul className="mt-2 divide-y divide-stone-100 text-sm">
                  {s.shares.filter((x) => x.status !== "self").map((x) => (
                    <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                      <span className="flex items-center gap-2"><Avatar name={x.name} size={26} />{x.member_id === user.id ? "You" : x.name.split(" ")[0]} <Money value={x.amount} className="text-stone-600" /></span>
                      <span className="flex items-center gap-2">
                        <Badge tone={STATUS[x.status].tone}>{STATUS[x.status].label}</Badge>
                        {x.member_id === user.id && x.status === "open" && <ShareBtn id={x.id} op="paid" label="Mark paid" />}
                        {(iPaid || user.is_admin) && (x.status === "open" || x.status === "marked_paid") && <ShareBtn id={x.id} op="confirm" label="Got it" />}
                        {user.is_admin && (x.status === "open" || x.status === "marked_paid") && <ShareBtn id={x.id} op="rent" label="Via rent" />}
                      </span>
                    </li>
                  ))}
                </ul>
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}

function ShareBtn({ id, op, label }: { id: string; op: string; label: string }) {
  return (
    <form action={shareAction}>
      <input type="hidden" name="id" value={id} /><input type="hidden" name="op" value={op} />
      <button className="rounded-lg border border-stone-300 px-2 py-0.5 text-xs font-medium">{label}</button>
    </form>
  );
}
