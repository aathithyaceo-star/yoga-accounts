"use client";

import { createPortal } from "react-dom";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";

/* ---------- Haptics ---------- */
export function haptic(pattern: number | number[] = 12) {
  try { navigator.vibrate?.(pattern); } catch { /* not supported (iPhone) */ }
}

/* ---------- Toasts ---------- */
type Toast = { id: number; text: string; tone: "ok" | "error" };
const ToastCtx = createContext<(text: string, tone?: Toast["tone"]) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((text: string, tone: Toast["tone"] = "ok") => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, text, tone }]);
    haptic(tone === "ok" ? 15 : [30, 40, 30]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3200);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 top-[max(0.75rem,env(safe-area-inset-top))] z-50 flex flex-col items-center gap-2 px-4">
        {toasts.map((t) => (
          <div key={t.id} className={`animate-toast pointer-events-auto flex items-center gap-2 rounded-2xl px-4 py-3 text-sm font-medium shadow-xl backdrop-blur-xl ${t.tone === "ok" ? "bg-peacock-900/90 text-white" : "bg-red-600/95 text-white"}`}>
            <span>{t.tone === "ok" ? "✓" : "!"}</span>{t.text}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

/* ---------- Bottom sheet (drag down to close) ---------- */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title?: ReactNode; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const start = useRef<number | null>(null);
  const [dy, setDy] = useState(0);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = ""; };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-40">
      <div className="animate-fade absolute inset-0 bg-peacock-900/40 backdrop-blur-[2px]" onClick={onClose} />
      <div ref={ref} role="dialog" aria-modal
        style={{ transform: `translateY(${dy}px)`, transition: start.current === null ? "transform .25s cubic-bezier(.2,.9,.3,1)" : "none" }}
        className="animate-sheet absolute inset-x-0 bottom-0 mx-auto max-h-[92dvh] max-w-xl overflow-y-auto rounded-t-[28px] bg-cream pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl">
        <div className="sticky top-0 z-10 touch-none bg-cream/95 px-5 pb-2 pt-3 backdrop-blur"
          onPointerDown={(e) => { start.current = e.clientY; (e.target as HTMLElement).setPointerCapture?.(e.pointerId); }}
          onPointerMove={(e) => { if (start.current !== null) setDy(Math.max(0, e.clientY - start.current)); }}
          onPointerUp={() => { const d = dy; start.current = null; setDy(0); if (d > 90) onClose(); }}
          // The phone can take over a touch (a scroll, a call, the app going to the background). Without this the
          // sheet stayed half-dragged and stopped following the finger.
          onPointerCancel={() => { start.current = null; setDy(0); }}>
          <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-stone-300" />
          {title && <h2 className="text-xl text-peacock-800">{title}</h2>}
        </div>
        <div className="px-5">{children}</div>
      </div>
    </div>
  );
}

/* ---------- Animated number ---------- */
export function CountUp({ value, prefix = "₹", className = "" }: { value: number; prefix?: string; className?: string }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) { setShown(value); return; }
    let raf = 0; const t0 = performance.now(); const dur = 700;
    const tick = (t: number) => { const k = Math.min(1, (t - t0) / dur); setShown(value * (1 - Math.pow(1 - k, 3))); if (k < 1) raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <span className={`tabular-nums ${className}`}>{prefix}{Math.round(shown).toLocaleString("en-IN")}</span>;
}

/* ---------- Progress ring ---------- */
export function Ring({ pct, size = 112, stroke = 10, children }: { pct: number; size?: number; stroke?: number; children?: ReactNode }) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  const [p, setP] = useState(0);
  useEffect(() => { const id = requestAnimationFrame(() => setP(Math.max(0, Math.min(1, pct)))); return () => cancelAnimationFrame(id); }, [pct]);
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <defs><linearGradient id="ring" x1="0" x2="1"><stop offset="0" stopColor="#f3d27a" /><stop offset="1" stopColor="#f2811d" /></linearGradient></defs>
        <circle cx={size / 2} cy={size / 2} r={r} stroke="rgb(255 255 255 / .15)" strokeWidth={stroke} fill="none" />
        <circle cx={size / 2} cy={size / 2} r={r} stroke="url(#ring)" strokeWidth={stroke} fill="none" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - p)} style={{ transition: "stroke-dashoffset 1s cubic-bezier(.2,.9,.3,1)" }} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div>
    </div>
  );
}

/* ---------- Flower petal shower (puṣpa-vṛṣṭi) on success ---------- */
export function petalShower() {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const colors = ["#f2811d", "#f3d27a", "#ee8bb0", "#fbbf24", "#fb923c"];
  const layer = document.createElement("div");
  layer.className = "pointer-events-none fixed inset-0 z-[60] overflow-hidden";
  for (let i = 0; i < 46; i++) {
    const p = document.createElement("span");
    const size = 8 + Math.random() * 10;
    p.style.cssText = `position:absolute;left:${Math.random() * 100}%;top:-20px;width:${size}px;height:${size * 1.4}px;background:${colors[i % colors.length]};border-radius:60% 0 60% 0;opacity:.95;transform:rotate(${Math.random() * 360}deg);animation:petal ${1.8 + Math.random() * 1.6}s cubic-bezier(.3,.6,.4,1) ${Math.random() * 0.5}s forwards`;
    layer.appendChild(p);
  }
  document.body.appendChild(layer);
  haptic([10, 60, 10]);
  setTimeout(() => layer.remove(), 4200);
}

/* ---------- Avatar with initials ---------- */
const HUES = ["from-saffron-500 to-amber-400", "from-peacock-700 to-peacock-600", "from-lotus-400 to-pink-500", "from-emerald-600 to-teal-500", "from-indigo-600 to-sky-500", "from-gold-600 to-amber-500"];
export function Avatar({ name, size = 36 }: { name: string; size?: number }) {
  const initials = name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();
  const h = [...name].reduce((a, ch) => a + ch.charCodeAt(0), 0) % HUES.length;
  return (
    <span className={`inline-flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br font-semibold text-white ${HUES[h]}`} style={{ width: size, height: size, fontSize: size * 0.38 }}>
      {initials}
    </span>
  );
}

/* ---------- A button that opens a sheet; a form inside closes it on success ---------- */
export function SheetButton({ label, title, className, children }: { label: ReactNode; title: string; className?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  return (
    <>
      <button type="button" onClick={() => { haptic(8); setOpen(true); }} className={`press ${className ?? "rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-stone-700"}`}>{label}</button>
      {/* Outside the card: a blurred card would otherwise hold the sheet inside it. */}
      {open && createPortal(<Sheet open onClose={close} title={title}><SheetClose.Provider value={close}>{children}</SheetClose.Provider></Sheet>, document.body)}
    </>
  );
}

/* ---------- Floating "new" button that opens a sheet; forms inside close it on success ---------- */
export const SheetClose = createContext<(() => void) | null>(null);

export function SheetLauncher({ label, title, param = "new", children }: { label: string; title: string; param?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    if (q.get(param)) { setOpen(true); history.replaceState(null, "", location.pathname); }
  }, [param]);
  return (
    <>
      <button onClick={() => { haptic(10); setOpen(true); }}
        className="press fixed bottom-[calc(6.5rem+env(safe-area-inset-bottom))] right-5 z-20 flex items-center gap-2 rounded-full bg-gradient-to-b from-saffron-500 to-saffron-600 py-3.5 pl-4 pr-5 font-semibold text-white shadow-[0_12px_30px_-8px_rgb(224_108_11/0.8)]">
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
        {label}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title={title}>
        <SheetClose.Provider value={() => { setOpen(false); petalShower(); }}>{children}</SheetClose.Provider>
      </Sheet>
    </>
  );
}
