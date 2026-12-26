/** Up to this many days in the month before counts as a short stay. */
export const SHORT_STAY_DAYS = 15;
/** Fewer days than this counts as a very short stay. */
export const WEEK_DAYS = 7;

export type ShortStayRents = { short_stay_rent: number; very_short_stay_rent: number };

/** The rent for someone who stayed this many days, or null when the normal rent applies. */
export function rentForStay(days: number, r: ShortStayRents): number | null {
  if (days < WEEK_DAYS) return r.very_short_stay_rent;
  if (days <= SHORT_STAY_DAYS) return r.short_stay_rent;
  return null;
}
