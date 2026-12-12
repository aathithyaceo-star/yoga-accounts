export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function inr(n: number): string {
  return "₹" + Math.abs(Number(n) || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 });
}

export function parseAmount(v: unknown): number {
  const n = Number(String(v ?? "").replace(/[,₹\s]/g, ""));
  return Number.isFinite(n) ? round2(n) : NaN;
}
