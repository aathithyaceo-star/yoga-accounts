import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { LoginForm } from "./login-form";
import { Lotus, Mantra } from "@/components/art";

export default async function LoginPage() {
  if (await currentUser()) redirect("/");
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-5">
      <div className="mb-6 text-center">
        <Lotus className="mx-auto mb-2 h-16 w-24" />
        <p className="font-display text-sm text-saffron-700">Hare Kṛṣṇa</p>
        <h1 className="text-3xl text-peacock-800">YOGA Accounts</h1>
        <p className="text-sm text-stone-600">Rent, reimbursements and shared expenses</p>
      </div>
      <LoginForm />
      <Mantra />
    </main>
  );
}
