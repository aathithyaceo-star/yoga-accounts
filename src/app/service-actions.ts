"use server";

import { requireServiceManager, requireUser } from "@/lib/auth";
import { attempt, bool, optId, str } from "@/lib/action-helpers";
import * as covers from "@/lib/services/covers";
import * as roster from "@/lib/services/roster";
import type { ActionState } from "./actions";

const int = (f: FormData, k: string) => (/^-?\d+$/.test(str(f, k)) ? Number(str(f, k)) : NaN);

// ---------- Residents ----------

export async function cantDoItAction(_: ActionState, f: FormData): Promise<ActionState> {
  const u = await requireUser();
  return attempt(async () => { await covers.cantDoIt(u.id, str(f, "slot"), str(f, "reason")); return "We've asked the others to cover."; });
}

export async function takeCoverAction(_: ActionState, f: FormData): Promise<ActionState> {
  const u = await requireUser();
  return attempt(async () => ((await covers.takeCover(u.id, str(f, "cover"))) ? "It's yours. Thank you!" : "Thank you! A manager will confirm."));
}

export async function addLeaveAction(_: ActionState, f: FormData): Promise<ActionState> {
  const u = await requireUser();
  return attempt(async () => {
    const n = await covers.addLeave(u.id, str(f, "from"), bool(f, "open_ended") ? null : str(f, "to") || str(f, "from"), str(f, "note"));
    return n ? `Noted. ${n} ${n === 1 ? "service was" : "services were"} offered to others.` : "Noted. You won't get services on those days.";
  });
}

export async function endLeaveAction(_: ActionState, f: FormData): Promise<ActionState> {
  const u = await requireUser();
  return attempt(async () => { await covers.endLeave(u.id, str(f, "id")); return "Welcome back!"; });
}

export async function preferencesAction(_: ActionState, f: FormData): Promise<ActionState> {
  const u = await requireUser();
  return attempt(async () => roster.savePreferences(u.id, ["pref1", "pref2", "pref3"].map((k) => str(f, k)), bool(f, "calendar")));
}

// ---------- Service managers ----------

export async function planWeekAction(_: ActionState, f: FormData): Promise<ActionState> {
  const m = await requireServiceManager();
  return attempt(async () => {
    const r = await roster.planWeek(m.id, str(f, "week"));
    return `${r.filled} filled${r.empty ? `, ${r.empty} still empty` : ""}.`;
  });
}

export async function publishWeekAction(_: ActionState, f: FormData): Promise<ActionState> {
  const m = await requireServiceManager();
  return attempt(async () => { await roster.publishWeek(m.id, str(f, "week")); return "Published. Everyone has been told."; });
}

export async function assignAction(_: ActionState, f: FormData): Promise<ActionState> {
  const m = await requireServiceManager();
  return attempt(async () => { await roster.assignByHand(m.id, str(f, "slot"), optId(f, "member")); });
}

export async function decideCoverAction(_: ActionState, f: FormData): Promise<ActionState> {
  const m = await requireServiceManager();
  return attempt(async () => { await covers.decideCover(m.id, str(f, "cover"), str(f, "decision") === "approve"); });
}

export async function saveServiceAction(_: ActionState, f: FormData): Promise<ActionState> {
  const m = await requireServiceManager();
  return attempt(async () => roster.saveService(m.id, {
    id: optId(f, "id") ?? undefined, name: str(f, "name"), days: f.getAll("days").map(Number), start_time: str(f, "start_time") || null,
    minutes: int(f, "minutes"), people: int(f, "people"), sunday_people: str(f, "sunday_people") ? int(f, "sunday_people") : null, active: f.has("id") ? bool(f, "active") : true,
  }));
}

export async function residentTableAction(_: ActionState, f: FormData): Promise<ActionState> {
  const m = await requireServiceManager();
  return attempt(async () => roster.saveResidentTable(m.id, f.getAll("person").map(String).map((id) => ({
    id, max: str(f, `max_${id}`) === "" ? null : int(f, `max_${id}`), allowed: f.getAll(`can_${id}`).map(String),
  })), f.getAll("service").map(String)));
}

export async function managerLeaveAction(_: ActionState, f: FormData): Promise<ActionState> {
  await requireServiceManager();
  return attempt(async () => {
    if (str(f, "end")) { await covers.endLeave("00000000-0000-0000-0000-000000000000", str(f, "end"), true); return "Leave ended."; }
    await covers.addLeave(str(f, "member"), str(f, "from"), bool(f, "open_ended") ? null : str(f, "to") || str(f, "from"), str(f, "note"));
  });
}

export async function serviceSettingsAction(_: ActionState, f: FormData): Promise<ActionState> {
  const m = await requireServiceManager();
  return attempt(async () => roster.saveServiceSettings(m.id, {
    service_weekly_max: int(f, "service_weekly_max"), service_remind_minutes: int(f, "service_remind_minutes"),
    service_shortage: str(f, "service_shortage") === "extra" ? "extra" : "gap", service_cover_approval: str(f, "service_cover_approval") === "true",
    service_cover_credits: int(f, "service_cover_credits"), service_plan_day: int(f, "service_plan_day"), service_auto_publish: bool(f, "service_auto_publish"),
  }));
}

export async function creditsAction(_: ActionState, f: FormData): Promise<ActionState> {
  const m = await requireServiceManager();
  return attempt(async () => covers.changeCredits(m.id, str(f, "member"), int(f, "amount") * (str(f, "op") === "use" ? -1 : 1), str(f, "reason")));
}
