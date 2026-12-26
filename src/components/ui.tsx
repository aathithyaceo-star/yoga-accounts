import type { ReactNode } from "react";
import { inr } from "@/lib/money";

export function Card({ title, children, action, className = "" }: { title?: ReactNode; children: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl border border-white/80 bg-white/85 backdrop-blur-sm p-4 shadow-[0_2px_12px_-4px_rgb(28_39_64/0.12)] ${className}`}>
      {(title || action) && (
        <div className="mb-3 flex items-center justify-between gap-2">
          {title && <h2 className="text-lg text-peacock-800">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block font-medium text-stone-700">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-stone-500">{hint}</span>}
    </label>
  );
}

export const inputCls = "w-full rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-base text-stone-900 focus:border-peacock-600 focus:ring-2 focus:ring-peacock-100 focus:outline-none";

export function Money({ value, className = "" }: { value: number; className?: string }) {
  return <span className={`tabular-nums ${className}`}>{value < 0 ? "−" : ""}{inr(value)}</span>;
}

export function Badge({ children, tone = "stone" }: { children: ReactNode; tone?: "stone" | "amber" | "green" | "red" | "blue" }) {
  const t = { stone: "bg-stone-100 text-stone-700", amber: "bg-amber-100 text-amber-800", green: "bg-emerald-100 text-emerald-800", red: "bg-red-100 text-red-700", blue: "bg-sky-100 text-sky-800" }[tone];
  return <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${t}`}>{children}</span>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="py-4 text-center text-sm text-stone-500">{children}</p>;
}

export function PageTitle({ children, sub }: { children: ReactNode; sub?: ReactNode }) {
  return (
    <div className="mb-4 pr-12">{/* room for the alerts bell */}
      <h1 className="text-2xl text-peacock-800">{children}</h1>
      {sub && <p className="text-sm text-stone-600">{sub}</p>}
    </div>
  );
}
