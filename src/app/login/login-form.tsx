"use client";

import { useActionState } from "react";
import { loginAction } from "@/app/actions";
import { Submit } from "@/components/forms";
import { inputCls } from "@/components/ui";

export function LoginForm() {
  const [state, action] = useActionState(loginAction, null);
  const codeStep = state?.step === "code";
  return (
    <form action={action} className="space-y-3 rounded-2xl border border-white/80 bg-white/85 backdrop-blur-sm p-5 shadow-[0_4px_24px_-6px_rgb(28_39_64/0.18)]">
      <input type="hidden" name="step" value={codeStep ? "code" : "email"} />
      <label className="block text-sm">
        <span className="mb-1 block font-medium">Email</span>
        <input name="email" type="email" required autoComplete="email" defaultValue={state?.email ?? ""} readOnly={codeStep} className={inputCls} />
      </label>
      {codeStep && (
        <label className="block text-sm">
          <span className="mb-1 block font-medium">6-digit code from your email</span>
          <input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} required autoFocus className={`${inputCls} tracking-[0.4em]`} />
        </label>
      )}
      {state?.error && <p className="text-sm text-red-700">{state.error}</p>}
      {state?.ok && state.message && <p className="text-sm text-emerald-700">{state.message} Check spam if you don&apos;t see it.</p>}
      <Submit className="w-full">{codeStep ? "Log in" : "Email me a code"}</Submit>
      {codeStep && <a href="/login" className="block text-center text-sm text-stone-500 underline">Use a different email</a>}
    </form>
  );
}
