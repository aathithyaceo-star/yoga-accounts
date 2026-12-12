/** UPI payment links. Android shows a chooser for upi://; iPhone needs each app's own scheme. */
export type UpiPayee = { upi_id: string; payee_name: string };

function query(a: UpiPayee, amount: number, note: string): string {
  const q = new URLSearchParams({ pa: a.upi_id, pn: a.payee_name || "YOGA", cu: "INR", tn: note.slice(0, 50) });
  if (amount > 0) q.set("am", amount.toFixed(2));
  return q.toString().replace(/\+/g, "%20");
}

export function upiLink(a: UpiPayee, amount: number, note: string): string {
  return `upi://pay?${query(a, amount, note)}`;
}

export function upiAppLinks(a: UpiPayee, amount: number, note: string) {
  const q = query(a, amount, note);
  return [
    { id: "gpay", name: "Google Pay", href: `gpay://upi/pay?${q}`, color: "from-sky-500 to-blue-600" },
    { id: "phonepe", name: "PhonePe", href: `phonepe://pay?${q}`, color: "from-violet-600 to-purple-700" },
    { id: "paytm", name: "Paytm", href: `paytmmp://pay?${q}`, color: "from-sky-400 to-cyan-600" },
    { id: "bhim", name: "BHIM", href: `bhim://pay?${q}`, color: "from-orange-500 to-emerald-600" },
  ];
}
