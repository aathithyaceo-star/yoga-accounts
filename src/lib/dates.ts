// All calendar dates are in India time. Dates are 'YYYY-MM-DD' strings.
export const TZ = "Asia/Kolkata";

export function todayIST(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export function addDays(date: string, n: number): string {
  const d = new Date(date + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86400000);
}

export function dayOfMonth(date: string): number {
  return Number(date.slice(8, 10));
}

/** Rent cycle ('YYYY-MM') that rent added on `date` belongs to. */
export function cycleFor(date: string, mode: "next" | "current"): string {
  let y = Number(date.slice(0, 4));
  let m = Number(date.slice(5, 7));
  if (mode === "next") {
    m += 1;
    if (m > 12) { m = 1; y += 1; }
  }
  return `${y}-${String(m).padStart(2, "0")}`;
}

/** The month before a 'YYYY-MM' cycle. */
export function previousCycle(cycle: string): string {
  const y = Number(cycle.slice(0, 4));
  const m = Number(cycle.slice(5, 7));
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function cycleName(cycle: string | null | undefined): string {
  if (!cycle || !/^\d{4}-\d{2}$/.test(cycle)) return cycle ?? "";
  return `${MONTHS[Number(cycle.slice(5, 7)) - 1]} ${cycle.slice(0, 4)}`;
}

export function niceDate(date: string | null | undefined): string {
  if (!date) return "";
  const [y, m, d] = date.slice(0, 10).split("-");
  return `${Number(d)} ${MONTHS[Number(m) - 1]} ${y}`;
}

export function ordinal(n: number): string {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const DAY_NAMES = DAYS;

/** 0 = Sunday. */
export function weekday(date: string): number {
  return new Date(date + "T00:00:00Z").getUTCDay();
}

/** The Monday of that date's week. */
export function weekStart(date: string): string {
  return addDays(date, -((weekday(date) + 6) % 7));
}

/** 'Mon 28 Dec' */
export function niceDay(date: string): string {
  const [, m, d] = date.split("-");
  return `${DAYS[weekday(date)]} ${Number(d)} ${MONTHS[Number(m) - 1]}`;
}

/** '07:45:00' to '7:45 AM' */
export function niceTime(time: string | null): string {
  if (!time) return "";
  const [h, m] = time.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}
