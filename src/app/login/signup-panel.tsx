"use client";

import { useActionState } from "react";
import { finishSignupAction, forgetSignupAction, signupAction } from "@/app/actions";
import { Go } from "./login-form";

const field = "mt-2 w-full rounded-2xl border border-white/20 bg-white/10 px-4 py-3.5 text-base text-white placeholder:text-white/40 outline-none focus:border-saffron-500 focus:bg-white/15";

/** For someone whose email is proven but who isn't a member yet: their details, then waiting for approval. */
export function SignupPanel({ email, status }: { email: string; status: "form" | "pending" | "approved" | "rejected" }) {
  const [state, action] = useActionState(signupAction, null);
  return (
    <div className="animate-rise rounded-[28px] border border-white/15 bg-white/10 p-5 shadow-[0_30px_60px_-30px_rgb(0_0_0/0.6)] backdrop-blur-2xl">
      {status === "form" && (
        <form action={action}>
          <h2 className="text-xl">Welcome! Tell us who you are</h2>
          <p className="mb-4 mt-1 text-sm text-peacock-100"><b className="break-words">{email}</b> is new here. If you already have an account, use the email the accounts team has for you.</p>
          <label className="block text-sm font-medium text-peacock-100" htmlFor="name">Full name</label>
          <input id="name" name="name" required minLength={2} maxLength={80} autoComplete="name" defaultValue={state?.name ?? ""} className={field} />
          <label className="mt-4 block text-sm font-medium text-peacock-100" htmlFor="phone">WhatsApp number</label>
          <input id="phone" name="phone" type="tel" required autoComplete="tel" inputMode="tel" placeholder="98765 43210" defaultValue={state?.phone ?? ""} className={field} />
          <p className="mb-4 mt-2 text-xs text-white/60">The accounts team may message you here to check it&apos;s you.</p>
          <Go>Send for approval</Go>
          {state?.error && <p role="alert" className="animate-rise mt-3 rounded-xl bg-red-500/20 px-3 py-2 text-sm text-red-100">{state.error}</p>}
        </form>
      )}
      {status === "pending" && (
        <>
          <h2 className="text-xl">Waiting for approval</h2>
          <p className="mt-1 text-sm text-peacock-100">The accounts team has your sign-up. We&apos;ll email <b className="break-words">{email}</b> as soon as they approve it.</p>
          <a href="/login" className="press mt-4 block rounded-2xl border border-white/25 py-3.5 text-center text-sm font-semibold">Check again</a>
        </>
      )}
      {status === "approved" && (
        <form action={finishSignupAction}>
          <h2 className="text-xl">You&apos;re approved</h2>
          <p className="mb-4 mt-1 text-sm text-peacock-100">Hare Krishna! Your account is ready.</p>
          <Go>Open the app</Go>
        </form>
      )}
      {status === "rejected" && (
        <>
          <h2 className="text-xl">Not approved</h2>
          <p className="mt-1 text-sm text-peacock-100">The accounts team didn&apos;t approve this sign-up. If that&apos;s a mistake, please talk to them.</p>
        </>
      )}
      <form action={forgetSignupAction} className="mt-4 text-center text-xs text-white/70"><button className="underline">Use another email</button></form>
    </div>
  );
}
