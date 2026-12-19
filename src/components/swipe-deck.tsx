"use client";

import { useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { haptic, useToast } from "./fx";

export type DeckItem = { id: string; content: ReactNode; approveLabel: string; rejectLabel: string; extra?: ReactNode };

/**
 * Tinder-style approval stack: swipe right to approve, left to reject, or use the buttons.
 * Each decision posts to a server action; the card leaves immediately.
 */
export function SwipeDeck({ items, decide, emptyText }: { items: DeckItem[]; decide: (f: FormData) => Promise<void>; emptyText: string }) {
  const [gone, setGone] = useState<string[]>([]);
  const [, start] = useTransition();
  const router = useRouter();
  const toast = useToast();
  const left = items.filter((i) => !gone.includes(i.id));

  function act(item: DeckItem, decision: "approve" | "reject", form?: HTMLFormElement | null) {
    setGone((g) => [...g, item.id]);
    haptic(decision === "approve" ? [12, 40, 12] : 25);
    const f = form ? new FormData(form) : new FormData();
    f.set("id", item.id);
    f.set("decision", decision);
    start(async () => {
      try { await decide(f); toast(decision === "approve" ? "Approved" : "Marked as rejected"); router.refresh(); }
      catch { setGone((g) => g.filter((x) => x !== item.id)); toast("Couldn't save. Please try again.", "error"); }
    });
  }

  if (!left.length) {
    return (
      <div className="animate-rise flex flex-col items-center rounded-3xl border border-white/80 bg-white/85 px-6 py-10 text-center shadow-sm">
        <span className="mb-2 text-4xl">🪷</span>
        <p className="font-display text-lg text-peacock-800">All clear</p>
        <p className="text-sm text-stone-500">{emptyText}</p>
      </div>
    );
  }
  return (
    <div>
      <div className="relative" style={{ height: 0, paddingBottom: 0 }} />
      <div className="grid">
        {left.slice(0, 3).reverse().map((item, idx, arr) => {
          const depth = arr.length - 1 - idx;
          return <Card key={item.id} item={item} depth={depth} onDecide={act} />;
        })}
      </div>
      <p className="mt-3 text-center text-xs text-stone-500">{left.length} waiting · swipe right to approve, left to reject</p>
    </div>
  );
}

function Card({ item, depth, onDecide }: { item: DeckItem; depth: number; onDecide: (i: DeckItem, d: "approve" | "reject", f?: HTMLFormElement | null) => void }) {
  const [dx, setDx] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [leaving, setLeaving] = useState<0 | 1 | -1>(0);
  const x0 = useRef<number | null>(null);
  const y0 = useRef(0);
  const formRef = useRef<HTMLFormElement>(null);
  const top = depth === 0;

  function finish(dir: 1 | -1) {
    if (leaving) return; // a double tap would send the same decision twice
    setLeaving(dir);
    setTimeout(() => onDecide(item, dir === 1 ? "approve" : "reject", formRef.current), 220);
  }
  const tx = leaving ? leaving * 600 : dx;
  const style = {
    gridArea: "1 / 1",
    transform: top ? `translateX(${tx}px) rotate(${tx / 22}deg)` : `translateY(${depth * 10}px) scale(${1 - depth * 0.04})`,
    transition: dragging ? "none" : "transform .3s cubic-bezier(.2,.9,.3,1), opacity .3s",
    opacity: leaving ? 0 : 1 - depth * 0.15,
    zIndex: 10 - depth,
    touchAction: "pan-y" as const,
  };
  return (
    <div style={style}
      onPointerDown={(e) => { if (!top || (e.target as HTMLElement).closest("input,button,a,summary,textarea")) return; x0.current = e.clientX; y0.current = e.clientY; setDragging(true); }}
      onPointerMove={(e) => { if (x0.current === null) return; const d = e.clientX - x0.current; if (Math.abs(d) > Math.abs(e.clientY - y0.current)) setDx(d); }}
      onPointerUp={() => { if (x0.current === null) return; x0.current = null; setDragging(false); if (dx > 110) finish(1); else if (dx < -110) finish(-1); else setDx(0); }}
      onPointerCancel={() => { x0.current = null; setDragging(false); setDx(0); }}
      className={`relative select-none overflow-hidden rounded-[28px] border border-white/80 bg-white p-5 shadow-[0_18px_40px_-18px_rgb(28_39_64/0.45)] ${top ? "" : "pointer-events-none"}`}>
      {top && dx !== 0 && (
        <span className={`absolute right-5 top-5 rounded-xl border-2 px-3 py-1 text-sm font-bold uppercase tracking-wider ${dx > 0 ? "rotate-12 border-emerald-600 text-emerald-600" : "-rotate-12 border-red-500 text-red-500"}`} style={{ opacity: Math.min(1, Math.abs(dx) / 110) }}>
          {dx > 0 ? item.approveLabel : item.rejectLabel}
        </span>
      )}
      {item.content}
      <form ref={formRef} onSubmit={(e) => e.preventDefault()} className="mt-4">
        {item.extra}
        <div className="mt-3 flex gap-3">
          <button type="button" onClick={() => finish(-1)} className="press flex h-14 w-14 items-center justify-center rounded-full border-2 border-red-200 bg-white text-red-500 shadow-sm" aria-label={item.rejectLabel}>
            <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button>
          <button type="button" onClick={() => finish(1)} className="press flex h-14 flex-1 items-center justify-center gap-2 rounded-full bg-gradient-to-b from-emerald-500 to-emerald-600 font-semibold text-white shadow-[0_10px_24px_-10px_rgb(5_150_105/0.9)]">
            <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round"><path d="M5 13l4 4L19 7" /></svg>
            {item.approveLabel}
          </button>
        </div>
      </form>
    </div>
  );
}
