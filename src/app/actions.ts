"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { finishSignup, forgetSignup, logout, requestLoginCode, requireAdmin, requireUser, signupEmail, verifyLoginCode } from "@/lib/auth";
import { parseAmount } from "@/lib/money";
import { todayIST } from "@/lib/dates";
import { saveSettings } from "@/lib/settings";
import { saveUpload } from "@/lib/storage";
import * as ledger from "@/lib/services/ledger";
import * as claims from "@/lib/services/claims";
import * as splits from "@/lib/services/splits";
import * as rentRequests from "@/lib/services/rent-requests";
import * as members from "@/lib/services/members";
import * as signups from "@/lib/services/signups";
import { runDaily, describeRun } from "@/lib/services/jobs";

export type ActionState = { ok: boolean; error?: string; message?: string; step?: string; email?: string; name?: string; phone?: string } | null;

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const bool = (f: FormData, k: string) => f.get(k) === "on" || f.get(k) === "true";
const optId = (f: FormData, k: string) => str(f, k) || null;

/** Runs a mutation, turning thrown errors into a friendly message for the form. */
async function attempt(fn: () => Promise<string | void>, paths: string[] = ["/"]): Promise<ActionState> {
  try {
    const message = (await fn()) || "Saved.";
    for (const p of paths) revalidatePath(p, "layout");
    return { ok: true, message };
  } catch (e) {
    if (e && typeof e === "object" && "digest" in e) throw e; // let redirects through
    console.error(e);
    return { ok: false, error: e instanceof Error ? e.message : "Something went wrong. Please try again." };
  }
}

// ---------- Login ----------

export async function loginAction(_: ActionState, f: FormData): Promise<ActionState> {
  const email = str(f, "email");
  if (!f.getAll("step").map(String).includes("email")) {
    const r = await verifyLoginCode(email, str(f, "code"));
    if (!r.ok) return { ok: false, error: r.error, step: "code", email };
    redirect(r.member ? "/" : "/login"); // the login page shows the sign-up form to someone new
  }
  const r = await requestLoginCode(email);
  if (!r.ok) return { ok: false, error: r.error, email };
  return { ok: true, step: "code", email, message: "We've emailed you a 6-digit code." };
}

export async function signupAction(_: ActionState, f: FormData): Promise<ActionState> {
  const email = await signupEmail();
  if (!email) redirect("/login");
  const p = { name: str(f, "name"), phone: str(f, "phone") };
  const r = await attempt(async () => { await signups.requestSignup(email, p); return "Sent to the accounts team."; }, ["/login"]);
  return r && { ...r, ...p }; // so a mistake in one field doesn't empty the other
}

export async function finishSignupAction() {
  redirect((await finishSignup()) ? "/" : "/login");
}

export async function forgetSignupAction() {
  await forgetSignup();
  redirect("/login");
}

export async function logoutAction() {
  await logout();
  redirect("/login");
}

// ---------- Residents ----------

export async function reportPaymentAction(_: ActionState, f: FormData): Promise<ActionState> {
  const u = await requireUser();
  return attempt(async () => {
    const method = str(f, "method") === "cash" ? "cash" : "upi";
    const proof = await saveUpload("proofs", u.id, f.get("proof") as File | null);
    await ledger.reportPayment(u.id, {
      amount: parseAmount(f.get("amount")), paid_on: str(f, "paid_on") || todayIST(), method,
      upi_account_id: optId(f, "upi_account_id"), utr: optId(f, "utr"), note: str(f, "note"), proof_path: proof,
    });
    return "Thanks! The accounts team will confirm it soon.";
  });
}

export async function promiseAction(_: ActionState, f: FormData): Promise<ActionState> {
  const u = await requireUser();
  return attempt(async () => {
    const amount = str(f, "amount") ? parseAmount(f.get("amount")) : null;
    await ledger.setCommitment(u.id, u.id, str(f, "promise_date"), amount, str(f, "note"));
    return "Noted. Reminders will pause until that day.";
  });
}

export async function cancelPromiseAction() {
  const u = await requireUser();
  await ledger.cancelCommitment(u.id);
  revalidatePath("/", "layout");
}

export async function shortStayAction(_: ActionState, f: FormData): Promise<ActionState> {
  const u = await requireUser();
  return attempt(async () => {
    const days = str(f, "days");
    await rentRequests.requestShortStay(u.id, str(f, "cycle"), /^\d+$/.test(days) ? Number(days) : NaN, str(f, "note"));
    return "Sent. The accounts team will look at it soon.";
  });
}

export async function withdrawShortStayAction(f: FormData) {
  const u = await requireUser();
  await rentRequests.withdrawShortStay(u.id, str(f, "id"));
  revalidatePath("/", "layout");
}

export async function submitClaimAction(_: ActionState, f: FormData): Promise<ActionState> {
  const u = await requireUser();
  return attempt(async () => {
    const bill = await saveUpload("bills", u.id, f.get("bill") as File | null);
    await claims.submitClaim(u.id, {
      category: str(f, "category"), event: str(f, "event"), description: str(f, "description"),
      amount: parseAmount(f.get("amount")), spent_on: str(f, "spent_on"), bill_path: bill,
    });
    return "Claim sent to the accounts team.";
  });
}

export async function withdrawClaimAction(f: FormData) {
  const u = await requireUser();
  await claims.withdrawClaim(u.id, str(f, "id"));
  revalidatePath("/claims");
}

export async function createSplitAction(_: ActionState, f: FormData): Promise<ActionState> {
  const u = await requireUser();
  return attempt(async () => {
    const mode = (["equal", "exact", "shares"].includes(str(f, "mode")) ? str(f, "mode") : "equal") as "equal" | "exact" | "shares";
    const people = f.getAll("people").map(String);
    const values: Record<string, number> = {};
    for (const p of people) values[p] = parseAmount(f.get(`value_${p}`));
    const payerId = u.is_admin && str(f, "payer_id") ? str(f, "payer_id") : u.id;
    await splits.createSplit(u.id, { payerId, description: str(f, "description"), total: parseAmount(f.get("total")), spent_on: str(f, "spent_on") || todayIST(), mode, people, values });
    return "Added. Everyone has been told what they owe.";
  });
}

export async function shareAction(f: FormData) {
  const u = await requireUser();
  const id = str(f, "id");
  const op = str(f, "op");
  if (op === "paid") await splits.markSharePaid(u.id, id);
  else if (op === "confirm") await splits.confirmShare(u.id, id, u.is_admin);
  else if (op === "rent" && u.is_admin) await splits.shareViaRent(u.id, id);
  else if (op === "cancel") await splits.cancelSplit(u.id, id, u.is_admin);
  revalidatePath("/", "layout");
}

export async function profileAction(_: ActionState, f: FormData): Promise<ActionState> {
  const u = await requireUser();
  return attempt(async () => {
    await members.updateProfile(u.id, { name: str(f, "name"), phone: str(f, "phone"), email_notifications: bool(f, "email_notifications") });
  });
}

export async function markReadAction() {
  const u = await requireUser();
  await members.markAllRead(u.id);
  revalidatePath("/", "layout");
}

// ---------- Accounts team ----------

export async function decidePaymentAction(f: FormData) {
  const a = await requireAdmin();
  const amount = str(f, "amount") ? parseAmount(f.get("amount")) : undefined;
  await ledger.decidePayment(a.id, str(f, "id"), str(f, "decision") === "rejected" ? "rejected" : "confirmed", amount, str(f, "note"));
  revalidatePath("/", "layout");
}

export async function recordPaymentAction(_: ActionState, f: FormData): Promise<ActionState> {
  const a = await requireAdmin();
  return attempt(async () => {
    await ledger.recordPayment(a.id, str(f, "member_id"), {
      amount: parseAmount(f.get("amount")), paid_on: str(f, "paid_on") || todayIST(),
      method: str(f, "method") === "cash" ? "cash" : "upi", upi_account_id: optId(f, "upi_account_id"), utr: optId(f, "utr"), note: str(f, "note"),
    });
    return "Payment recorded.";
  });
}

export async function adjustmentAction(_: ActionState, f: FormData): Promise<ActionState> {
  const a = await requireAdmin();
  return attempt(async () => {
    const amt = parseAmount(f.get("amount"));
    await ledger.addAdjustment(a.id, str(f, "member_id"), str(f, "direction") === "credit" ? -amt : amt, str(f, "reason"));
    return "Adjustment saved.";
  });
}

export async function adminPromiseAction(_: ActionState, f: FormData): Promise<ActionState> {
  const a = await requireAdmin();
  return attempt(async () => {
    const amount = str(f, "amount") ? parseAmount(f.get("amount")) : null;
    await ledger.setCommitment(a.id, str(f, "member_id"), str(f, "promise_date"), amount, str(f, "note"));
    return "Promise saved. Reminders pause until then.";
  });
}

export async function decideClaimAction(f: FormData) {
  const a = await requireAdmin();
  const d = str(f, "decision");
  await claims.decideClaim(a.id, str(f, "id"), d === "rent" ? "rent" : d === "reject" ? "reject" : "payout", str(f, "note"));
  revalidatePath("/", "layout");
}

export async function paidOutAction(f: FormData) {
  const a = await requireAdmin();
  await claims.markPaidOut(a.id, str(f, "id"));
  revalidatePath("/", "layout");
}

export async function saveMemberAction(_: ActionState, f: FormData): Promise<ActionState> {
  const a = await requireAdmin();
  return attempt(async () => {
    const rent = str(f, "rent") ? parseAmount(f.get("rent")) : null;
    await members.saveMember(a.id, {
      id: optId(f, "id") ?? undefined, email: str(f, "email"), name: str(f, "name"), phone: str(f, "phone"),
      is_resident: bool(f, "is_resident"), is_admin: bool(f, "is_admin"), rent, upi_account_id: optId(f, "upi_account_id"),
      active: f.has("id") ? bool(f, "active") : true, joined_on: optId(f, "joined_on"),
    });
    return "Saved.";
  });
}

export async function decideSignupAction(_: ActionState, f: FormData): Promise<ActionState> {
  const a = await requireAdmin();
  return attempt(async () => {
    if (str(f, "decision") === "reject") {
      await signups.rejectSignup(a.id, str(f, "id"));
      return "Sign-up declined.";
    }
    const rent = str(f, "rent") ? parseAmount(f.get("rent")) : null;
    const name = await signups.approveSignup(a.id, str(f, "id"), { rent, formerId: optId(f, "former_id") });
    return `${name} is added.`;
  });
}

export async function saveUpiAction(_: ActionState, f: FormData): Promise<ActionState> {
  const a = await requireAdmin();
  return attempt(async () => {
    await members.saveUpiAccount(a.id, {
      id: optId(f, "id") ?? undefined, label: str(f, "label"), upi_id: str(f, "upi_id"), payee_name: str(f, "payee_name"),
      bank: str(f, "bank"), is_default: bool(f, "is_default"), active: f.has("id") ? bool(f, "active") : true,
    });
  });
}

export async function saveSettingsAction(_: ActionState, f: FormData): Promise<ActionState> {
  await requireAdmin();
  return attempt(async () => {
    const values: Record<string, unknown> = {};
    for (const [k, v] of f.entries()) if (!k.startsWith("$")) values[k] = v;
    values.email_reminders = bool(f, "email_reminders");
    await saveSettings(values);
    return "Settings saved.";
  });
}

export async function runDailyAction(_: ActionState): Promise<ActionState> {
  await requireAdmin();
  return attempt(async () => describeRun(await runDaily(todayIST(), true)));
}

export async function generateRentAction(_: ActionState, f: FormData): Promise<ActionState> {
  const a = await requireAdmin();
  return attempt(async () => {
    const r = await ledger.generateRent(str(f, "cycle"), a.id);
    return r.added ? `Rent added for ${r.added} people.` : "Everyone already has rent for that month.";
  });
}

/** Used by the swipe deck: decision is approve or reject. */
export async function deckPaymentAction(f: FormData) {
  const a = await requireAdmin();
  const amount = str(f, "amount") ? parseAmount(f.get("amount")) : undefined;
  await ledger.decidePayment(a.id, str(f, "id"), str(f, "decision") === "approve" ? "confirmed" : "rejected", amount, str(f, "note"));
  revalidatePath("/", "layout");
}

export async function deckClaimAction(f: FormData) {
  const a = await requireAdmin();
  const decision = str(f, "decision") === "approve" ? (bool(f, "to_rent") ? "rent" : "payout") : "reject";
  await claims.decideClaim(a.id, str(f, "id"), decision, str(f, "note"));
  revalidatePath("/", "layout");
}

export async function deckRentRequestAction(f: FormData) {
  const a = await requireAdmin();
  await rentRequests.decideShortStay(a.id, str(f, "id"), str(f, "decision") === "approve" ? "approved" : "rejected", str(f, "note"));
  revalidatePath("/", "layout");
}
