import { daysBetween, dayOfMonth } from "../dates";

export type ReminderKind = "rent" | "followup" | "promise";

/**
 * Decides whether a member gets a rent reminder today.
 * - Nothing when the balance is cleared or they were already reminded today.
 * - Paused until a promised pay date; on that date a "promise" reminder.
 * - On rent day: the first reminder. Otherwise a follow-up every N days,
 *   counted from the last reminder or the promised date, whichever is later.
 */
export function reminderKind(input: {
  today: string;
  balance: number;
  rentDay: number;
  followupEvery: number;
  lastReminder: string | null;
  promiseDate: string | null;
}): ReminderKind | null {
  const { today, balance, rentDay, followupEvery, lastReminder, promiseDate } = input;
  if (balance <= 0) return null;
  if (lastReminder === today) return null;
  if (promiseDate && promiseDate > today) return null;
  if (promiseDate && promiseDate === today) return "promise";
  if (dayOfMonth(today) === rentDay) return "rent";
  let anchor = lastReminder ?? "";
  if (promiseDate && promiseDate > anchor) anchor = promiseDate;
  if (!anchor || daysBetween(anchor, today) >= followupEvery) return "followup";
  return null;
}
