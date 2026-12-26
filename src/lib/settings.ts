import { db } from "./db";

export type Settings = {
  community_name: string;
  default_rent: number;
  short_stay_rent: number;
  very_short_stay_rent: number;
  rent_day: number;
  due_day: number;
  followup_every_days: number;
  rent_cycle: "next" | "current";
  reimbursement_default_settlement: "rent" | "payout";
  reimbursement_auto_approve_below: number;
  split_default_settlement: "direct" | "rent";
  split_reminder_every_days: number;
  email_reminders: boolean;
  rent_message: string;
  promise_message: string;
  service_weekly_max: number;
  service_remind_minutes: number;
  service_shortage: "gap" | "extra";
  service_cover_approval: boolean;
  service_cover_credits: number;
  service_plan_day: number;
  service_auto_publish: boolean;
};

export const DEFAULT_SETTINGS: Settings = {
  community_name: "YOGA",
  default_rent: 11500,
  short_stay_rent: 9500,
  very_short_stay_rent: 7000,
  rent_day: 25,
  due_day: 2,
  followup_every_days: 2,
  rent_cycle: "next",
  reimbursement_default_settlement: "payout",
  reimbursement_auto_approve_below: 0,
  split_default_settlement: "direct",
  split_reminder_every_days: 3,
  email_reminders: true,
  rent_message: "Hi {name}, your {community} rent balance for {cycle} is ₹{balance}. Please pay by the {due_day}.",
  promise_message: "Hi {name}, as you mentioned, your rent balance of ₹{balance} is due today.",
  service_weekly_max: 3,
  service_remind_minutes: 30,
  service_shortage: "gap",
  service_cover_approval: false,
  service_cover_credits: 5,
  service_plan_day: 6,
  service_auto_publish: false,
};

export const SETTING_LABELS: Record<keyof Settings, string> = {
  community_name: "Community name",
  default_rent: "Default monthly rent (₹)",
  short_stay_rent: "Rent for a stay of 15 days or less (₹)",
  very_short_stay_rent: "Rent for a stay of less than a week (₹)",
  rent_day: "Day rent is added and the first reminder goes out",
  due_day: "Pay-by day shown in reminders",
  followup_every_days: "Days between follow-up reminders",
  rent_cycle: "Rent added on that day is for the next or the current month",
  reimbursement_default_settlement: "Approved reimbursements are settled by",
  reimbursement_auto_approve_below: "Auto-approve claims below ₹ (0 = off)",
  split_default_settlement: "Shared expenses are settled",
  split_reminder_every_days: "Days between reminders for unpaid shares (0 = off)",
  email_reminders: "Also send reminders by email",
  rent_message: "Rent reminder message",
  promise_message: "Message on a promised pay date",
  service_weekly_max: "Services a week for each resident, at most",
  service_remind_minutes: "Minutes before a service the reminder goes out",
  service_shortage: "When there aren't enough people",
  service_cover_approval: "A manager approves who covers a service",
  service_cover_credits: "Credits for covering a service",
  service_plan_day: "Day next week's plan is drafted (0 = Sunday, 7 = never)",
  service_auto_publish: "Publish the drafted plan without a check",
};

/** Coerces raw values into the right types and safe ranges. */
export function normalizeSettings(raw: Partial<Record<string, unknown>>): Settings {
  const s = { ...DEFAULT_SETTINGS } as Record<string, unknown>;
  for (const [k, v] of Object.entries(raw)) if (k in DEFAULT_SETTINGS && v !== undefined && v !== null) s[k] = v;
  const int = (v: unknown, d: number, min: number, max: number) => {
    const n = Math.round(Number(v));
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d;
  };
  const num = (v: unknown, d: number) => (Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : d);
  return {
    community_name: String(s.community_name || "YOGA"),
    default_rent: num(s.default_rent, 11500),
    short_stay_rent: num(s.short_stay_rent, 9500),
    very_short_stay_rent: num(s.very_short_stay_rent, 7000),
    rent_day: int(s.rent_day, 25, 1, 28),
    due_day: int(s.due_day, 2, 1, 31),
    followup_every_days: int(s.followup_every_days, 2, 1, 30),
    rent_cycle: s.rent_cycle === "current" ? "current" : "next",
    reimbursement_default_settlement: s.reimbursement_default_settlement === "rent" ? "rent" : "payout",
    reimbursement_auto_approve_below: num(s.reimbursement_auto_approve_below, 0),
    split_default_settlement: s.split_default_settlement === "rent" ? "rent" : "direct",
    split_reminder_every_days: int(s.split_reminder_every_days, 3, 0, 30),
    email_reminders: s.email_reminders === true || s.email_reminders === "true",
    rent_message: String(s.rent_message || DEFAULT_SETTINGS.rent_message),
    promise_message: String(s.promise_message || DEFAULT_SETTINGS.promise_message),
    service_weekly_max: int(s.service_weekly_max, 3, 0, 21),
    service_remind_minutes: int(s.service_remind_minutes, 30, 5, 180),
    service_shortage: s.service_shortage === "extra" ? "extra" : "gap",
    service_cover_approval: s.service_cover_approval === true || s.service_cover_approval === "true",
    service_cover_credits: int(s.service_cover_credits, 5, 0, 100),
    service_plan_day: int(s.service_plan_day, 6, 0, 7),
    service_auto_publish: s.service_auto_publish === true || s.service_auto_publish === "true",
  };
}

export async function getSettings(): Promise<Settings> {
  const rows = await db()<{ key: string; value: unknown }[]>`select key, value from settings`;
  return normalizeSettings(Object.fromEntries(rows.map((r) => [r.key, r.value])));
}

export async function saveSettings(values: Partial<Record<keyof Settings, unknown>>): Promise<Settings> {
  const current = await getSettings();
  const next = normalizeSettings({ ...current, ...values });
  const sql = db();
  await sql.begin(async (tx) => {
    for (const [key, value] of Object.entries(next)) {
      await tx`insert into settings (key, value, updated_at) values (${key}, ${tx.json(value as never)}, now())
               on conflict (key) do update set value = excluded.value, updated_at = now()`;
    }
  });
  return next;
}

export function fillTemplate(tpl: string, vars: Record<string, string | number>): string {
  return tpl.replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined ? String(vars[k]) : m));
}
