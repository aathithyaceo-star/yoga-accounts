import { redirect } from "next/navigation";
import { currentUser, signupEmail } from "@/lib/auth";
import { signupStatus } from "@/lib/services/signups";
import { LoginForm } from "./login-form";
import { SignupPanel } from "./signup-panel";
import { Lotus, PeacockFeather } from "@/components/art";

export default async function LoginPage() {
  if (await currentUser()) redirect("/");
  const newEmail = await signupEmail();
  const status = newEmail ? await signupStatus(newEmail) : null;
  return (
    <main className="relative flex min-h-dvh flex-col overflow-hidden bg-gradient-to-b from-peacock-900 via-peacock-800 to-peacock-700 text-white">
      {/* drifting rain-cloud glows */}
      <div className="animate-glow absolute -left-24 -top-24 h-80 w-80 rounded-full bg-peacock-600/60 blur-3xl" />
      <div className="animate-glow absolute -right-28 top-24 h-96 w-96 rounded-full bg-saffron-500/25 blur-3xl" style={{ animationDelay: "-2s" }} />
      <div className="animate-glow absolute -bottom-32 left-10 h-96 w-96 rounded-full bg-lotus-400/20 blur-3xl" style={{ animationDelay: "-4s" }} />
      <svg className="absolute inset-x-0 top-0 h-56 w-full opacity-[0.12]" viewBox="0 0 400 200" preserveAspectRatio="none" aria-hidden>
        <path d="M0 120 Q 40 80 90 100 T 180 90 T 270 100 T 400 80 V0 H0Z" fill="white" />
        <path d="M0 150 Q 60 110 120 130 T 240 120 T 400 120 V0 H0Z" fill="white" opacity=".5" />
      </svg>
      <PeacockFeather className="absolute -right-4 top-10 h-56 w-32 rotate-[24deg] opacity-25" />

      <div className="relative mx-auto flex w-full max-w-sm flex-1 flex-col justify-center px-6 py-10">
        <div className="animate-rise mb-8 text-center">
          <div className="mx-auto mb-4 flex h-24 w-24 items-center justify-center rounded-[32px] bg-white/10 shadow-[inset_0_1px_0_rgb(255_255_255/0.25),0_20px_40px_-15px_rgb(0_0_0/0.5)] backdrop-blur-xl">
            <Lotus className="h-14 w-20" />
          </div>
          <p className="font-display text-sm tracking-wide text-gold-300">Hare Kṛṣṇa</p>
          <h1 className="mt-1 text-4xl">YOGA Accounts</h1>
          <p className="mt-2 text-sm text-peacock-100">Rent, reimbursements and shared expenses, in one place.</p>
        </div>
        {newEmail && status ? <SignupPanel email={newEmail} status={status} /> : <LoginForm />}
      </div>
      <p className="relative pb-[max(1.25rem,env(safe-area-inset-bottom))] text-center font-display text-xs leading-relaxed text-white/50">
        Hare Kṛṣṇa Hare Kṛṣṇa Kṛṣṇa Kṛṣṇa Hare Hare<br />Hare Rāma Hare Rāma Rāma Rāma Hare Hare
      </p>
    </main>
  );
}
