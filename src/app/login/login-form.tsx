"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { loginAction } from "@/app/actions";

export function Go({ children }: { children: React.ReactNode }) {
  const { pending } = useFormStatus();
  return (
    <button disabled={pending} className="press flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-b from-saffron-500 to-saffron-600 py-4 text-base font-semibold text-white shadow-[0_14px_34px_-12px_rgb(242_129_29/0.9)] disabled:opacity-70">
      {pending ? <span className="h-5 w-5 animate-spin rounded-full border-2 border-white/40 border-t-white" /> : <>{children}<svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2}><path d="M5 12h14M13 6l6 6-6 6" /></svg></>}
    </button>
  );
}

export function LoginForm() {
  const [state, action] = useActionState(loginAction, null);
  const codeStep = state?.step === "code";
  const [digits, setDigits] = useState(["", "", "", "", "", ""]);
  const boxes = useRef<(HTMLInputElement | null)[]>([]);
  const formRef = useRef<HTMLFormElement>(null);
  const [wait, setWait] = useState(0);

  useEffect(() => { if (codeStep) { setDigits(["", "", "", "", "", ""]); boxes.current[0]?.focus(); setWait(30); } }, [codeStep, state]);
  useEffect(() => { if (wait <= 0) return; const t = setTimeout(() => setWait(wait - 1), 1000); return () => clearTimeout(t); }, [wait]);

  function setAt(i: number, v: string) {
    const clean = v.replace(/\D/g, "");
    if (clean.length > 1) { // pasted or autofilled the whole code
      const next = clean.slice(0, 6).split("");
      while (next.length < 6) next.push("");
      setDigits(next);
      if (clean.length >= 6) setTimeout(() => formRef.current?.requestSubmit(), 50);
      return;
    }
    const next = [...digits]; next[i] = clean; setDigits(next);
    if (clean && i < 5) boxes.current[i + 1]?.focus();
    if (next.every(Boolean)) setTimeout(() => formRef.current?.requestSubmit(), 50);
  }

  return (
    <form ref={formRef} action={action} className="animate-rise rounded-[28px] border border-white/15 bg-white/10 p-5 shadow-[0_30px_60px_-30px_rgb(0_0_0/0.6)] backdrop-blur-2xl" style={{ animationDelay: "80ms" }}>
      <input type="hidden" name="step" value={codeStep ? "code" : "email"} />
      {!codeStep ? (
        <>
          <label className="block text-sm font-medium text-peacock-100" htmlFor="email">Your email</label>
          <input id="email" name="email" type="email" required autoComplete="email" inputMode="email" placeholder="you@gmail.com" defaultValue={state?.email ?? ""}
            className="mt-2 w-full rounded-2xl border border-white/20 bg-white/10 px-4 py-3.5 text-base text-white placeholder:text-white/40 outline-none focus:border-saffron-500 focus:bg-white/15" />
          <p className="mb-4 mt-2 text-xs text-white/60">We&apos;ll email you a 6-digit code. No password needed. New here? Start the same way to sign up.</p>
          <Go>Continue</Go>
        </>
      ) : (
        <>
          <input type="hidden" name="email" value={state?.email ?? ""} />
          <input type="hidden" name="code" value={digits.join("")} />
          <p className="text-sm text-peacock-100">Enter the code sent to</p>
          <p className="mb-4 truncate font-semibold">{state?.email}</p>
          <div className="mb-4 flex justify-between gap-2">
            {digits.map((d, i) => (
              <input key={i} ref={(el) => { boxes.current[i] = el; }} value={d} inputMode="numeric" autoComplete={i === 0 ? "one-time-code" : "off"} aria-label={`Digit ${i + 1}`}
                onChange={(e) => setAt(i, e.target.value)}
                onKeyDown={(e) => { if (e.key === "Backspace" && !digits[i] && i > 0) boxes.current[i - 1]?.focus(); }}
                className={`h-14 w-full min-w-0 rounded-2xl border bg-white/10 text-center text-2xl font-bold outline-none transition focus:border-saffron-500 focus:bg-white/20 ${d ? "border-white/40" : "border-white/15"}`} />
            ))}
          </div>
          <Go>Log in</Go>
          <div className="mt-4 flex items-center justify-between text-xs text-white/70">
            <a href="/login" className="underline">Use another email</a>
            {wait > 0 ? <span>Resend in {wait}s</span> : (
              <button type="submit" name="step" value="email" formNoValidate className="underline">Resend code</button>
            )}
          </div>
        </>
      )}
      {state?.error && <p className="animate-rise mt-3 rounded-xl bg-red-500/20 px-3 py-2 text-sm text-red-100">{state.error}</p>}
      {state?.ok && state.message && codeStep && <p className="mt-3 text-center text-xs text-emerald-200">{state.message} Check spam if it&apos;s not there.</p>}
    </form>
  );
}
