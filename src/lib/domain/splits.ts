import { round2 } from "../money";

export type SplitMode = "equal" | "exact" | "shares";

/**
 * Works out each person's share of a shared expense.
 * - equal: total divided evenly; leftover paise go to the payer (or the first person).
 * - exact: amounts typed in must add up to the total.
 * - shares: amounts proportional to weights (e.g. 2 shares for someone who had double).
 */
export function computeShares(
  total: number,
  mode: SplitMode,
  people: string[],
  payerId: string,
  values: Record<string, number> = {},
): Record<string, number> {
  const ids = [...new Set(people)];
  if (!(total > 0)) throw new Error("Total must be more than 0.");
  if (ids.length === 0 || (ids.length === 1 && ids[0] === payerId)) throw new Error("Pick at least one other person.");
  const out: Record<string, number> = {};
  if (mode === "exact") {
    let sum = 0;
    for (const id of ids) {
      const v = round2(Number(values[id] ?? 0));
      if (!(v >= 0)) throw new Error("Amounts can't be negative.");
      out[id] = v;
      sum += v;
    }
    if (Math.abs(round2(sum) - total) > 0.01) throw new Error(`The amounts add up to ₹${round2(sum)}, not ₹${total}.`);
    return out;
  }
  const weights = ids.map((id) => (mode === "shares" ? Number(values[id] ?? 0) : 1));
  if (weights.some((w) => !(w >= 0)) || weights.reduce((a, b) => a + b, 0) <= 0) throw new Error("Give at least one person a share.");
  const totalWeight = weights.reduce((a, b) => a + b, 0);
  let assigned = 0;
  ids.forEach((id, i) => {
    const v = Math.floor((total * 100 * weights[i]) / totalWeight) / 100;
    out[id] = v;
    assigned += v;
  });
  const rest = round2(total - assigned);
  const absorb = ids.includes(payerId) ? payerId : ids[0];
  out[absorb] = round2(out[absorb] + rest);
  return out;
}

/** Nets out what two people owe each other across many shares. */
export function netPairs(debts: { from: string; to: string; amount: number }[]): { from: string; to: string; amount: number }[] {
  const m = new Map<string, number>();
  for (const d of debts) {
    if (d.from === d.to) continue;
    const [a, b] = d.from < d.to ? [d.from, d.to] : [d.to, d.from];
    const key = `${a}|${b}`;
    m.set(key, round2((m.get(key) ?? 0) + (d.from === a ? d.amount : -d.amount)));
  }
  const out: { from: string; to: string; amount: number }[] = [];
  for (const [key, v] of m) {
    const [a, b] = key.split("|");
    if (Math.abs(v) < 0.005) continue;
    out.push(v > 0 ? { from: a, to: b, amount: v } : { from: b, to: a, amount: -v });
  }
  return out;
}
