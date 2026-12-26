import { revalidatePath } from "next/cache";
import type { ActionState } from "@/app/actions";

export const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
export const bool = (f: FormData, k: string) => f.get(k) === "on" || f.get(k) === "true";
export const optId = (f: FormData, k: string) => str(f, k) || null;

/** Runs a mutation, turning thrown errors into a friendly message for the form. */
export async function attempt(fn: () => Promise<string | void>, paths: string[] = ["/"]): Promise<ActionState> {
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
