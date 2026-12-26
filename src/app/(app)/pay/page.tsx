import Link from "next/link";
import QRCode from "qrcode";
import { requireUser } from "@/lib/auth";
import { balanceOf, latestCycle, activeCommitment } from "@/lib/services/ledger";
import { shortStayFor } from "@/lib/services/rent-requests";
import { ShortStayCard } from "@/components/short-stay";
import { payeeFor } from "@/lib/services/members";
import { cycleName, niceDate, todayIST } from "@/lib/dates";
import { upiLink } from "@/lib/upi";
import { getSettings } from "@/lib/settings";
import { PayFlow } from "./pay-flow";

export default async function PayPage() {
  const user = await requireUser();
  const [bal, payee, cycle, s, promise, stay] = await Promise.all([balanceOf(user.id), payeeFor(user.id), latestCycle(), getSettings(), activeCommitment(user.id), user.is_resident ? shortStayFor(user.id) : null]);
  const due = Math.max(0, bal.balance - bal.pending);
  const note = `${s.community_name} rent ${cycleName(cycle)} ${user.name.split(" ")[0]}`;
  const qr = payee ? await QRCode.toString(upiLink(payee, due, note), { type: "svg", margin: 0, color: { dark: "#072f3b", light: "#ffffff" } }) : "";
  return (
    <>
      <div className="mb-4 flex items-center gap-3">
        <Link href="/" className="press flex h-10 w-10 items-center justify-center rounded-full bg-white shadow-sm" aria-label="Back">
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2}><path d="M15 6l-6 6 6 6" /></svg>
        </Link>
        <div>
          <h1 className="text-2xl text-peacock-800">Pay rent</h1>
          <p className="text-xs text-stone-500">{cycleName(cycle)}{promise ? ` · you said you'll pay on ${niceDate(promise.promise_date)}` : ""}</p>
        </div>
      </div>
      <PayFlow due={due} payee={payee && { id: payee.id, label: payee.label, upi_id: payee.upi_id, payee_name: payee.payee_name }} note={note} today={todayIST()} qrSvg={qr} promiseDate={promise?.promise_date ?? null} dueDay={s.due_day} />
      {stay && <ShortStayCard stay={stay} rents={{ short_stay_rent: s.short_stay_rent, very_short_stay_rent: s.very_short_stay_rent }} />}
    </>
  );
}
