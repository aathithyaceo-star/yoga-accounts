/**
 * An Indian mobile number as +91XXXXXXXXXX, or null if it isn't one.
 * Accepts the ways people type it: 98765 43210, 098765-43210, 919876543210, +91 98765 43210.
 */
export function indianMobile(raw: unknown): string | null {
  const s = String(raw ?? "").trim();
  if (!/^\+?[\d\s().-]+$/.test(s)) return null;
  const digits = s.replace(/\D/g, "");
  const m = s.startsWith("+") ? /^91([6-9]\d{9})$/.exec(digits) : /^(?:0091|91|0)?([6-9]\d{9})$/.exec(digits);
  if (!m || /^(\d)\1{9}$/.test(m[1])) return null; // 9999999999 and the like
  return `+91${m[1]}`;
}

export function prettyPhone(phone: string): string {
  return phone.replace(/^\+91(\d{5})(\d{5})$/, "+91 $1 $2");
}
