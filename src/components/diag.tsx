"use client";

import { useEffect } from "react";

/**
 * Freeze recorder. Notes problems on this phone and sends them to Admin > Diagnostics:
 * - "stall": the screen could not respond for 2 s or more (the page's code was busy)
 * - "slow-load": a page stayed on the grey loading blocks for 8 s or more
 * - "slow-save": a Save button stayed on "Please wait…" for 8 s or more
 * - "js-error" / "error-screen": something broke
 * Reports are queued on the phone and sent when possible, so nothing is lost when offline.
 */
type Ev = { kind: string; page?: string; detail?: string; ms?: number };
const KEY = "diag_queue";

function queue(): Ev[] {
  try { return JSON.parse(localStorage.getItem(KEY) || "[]"); } catch { return []; }
}

let timer: ReturnType<typeof setTimeout> | null = null;
function flush() {
  timer = null;
  const q = queue();
  if (!q.length || !navigator.onLine) return;
  localStorage.removeItem(KEY);
  const keep = () => {
    localStorage.setItem(KEY, JSON.stringify([...q, ...queue()].slice(-50)));
    timer ??= setTimeout(flush, 30_000); // try again later
  };
  fetch("/api/diag", { method: "POST", body: JSON.stringify(q.slice(-20)), keepalive: true, headers: { "Content-Type": "application/json" } })
    .then((r) => { if (!r.ok) keep(); }, keep);
}

export function report(e: Ev) {
  try {
    const conn = (navigator as unknown as { connection?: { effectiveType?: string } }).connection;
    const ev = { page: location.pathname, ...e, detail: [e.detail, conn?.effectiveType && `net ${conn.effectiveType}`, !navigator.onLine && "offline"].filter(Boolean).join(" · ") };
    localStorage.setItem(KEY, JSON.stringify([...queue(), ev].slice(-50)));
    timer ??= setTimeout(flush, 1500);
  } catch { /* never let the recorder break the app */ }
}

/** Reports when something visible has been waiting too long, and how long it took in the end. */
export function useSlowWatch(active: boolean, kind: "slow-load" | "slow-save", detail?: string) {
  useEffect(() => {
    if (!active) return;
    const t0 = performance.now();
    let reported = false;
    const t = setTimeout(() => { reported = true; report({ kind, detail: `${detail ?? ""} still waiting`.trim(), ms: 8000 }); }, 8000);
    return () => {
      clearTimeout(t);
      if (reported) report({ kind, detail: `${detail ?? ""} finished`.trim(), ms: Math.round(performance.now() - t0) });
    };
  }, [active, kind, detail]);
}

export function DiagRecorder() {
  useEffect(() => {
    const onError = (e: ErrorEvent) => report({ kind: "js-error", detail: `${e.message} @ ${e.filename?.split("/").pop()}:${e.lineno}` });
    const onRejection = (e: PromiseRejectionEvent) => report({ kind: "js-error", detail: `unhandled: ${String((e.reason as Error)?.message ?? e.reason).slice(0, 300)}` });
    addEventListener("error", onError);
    addEventListener("unhandledrejection", onRejection);
    // Stall detector: a 500 ms tick that arrives late means the page couldn't respond to taps.
    let last = performance.now();
    const tick = setInterval(() => {
      const now = performance.now(), gap = now - last - 500;
      last = now;
      if (gap >= 2000 && document.visibilityState === "visible") report({ kind: "stall", ms: Math.round(gap) });
    }, 500);
    const onVis = () => { last = performance.now(); if (document.visibilityState === "visible") flush(); };
    document.addEventListener("visibilitychange", onVis);
    addEventListener("online", flush);
    flush();
    return () => {
      removeEventListener("error", onError); removeEventListener("unhandledrejection", onRejection);
      clearInterval(tick); document.removeEventListener("visibilitychange", onVis); removeEventListener("online", flush);
    };
  }, []);
  return null;
}
