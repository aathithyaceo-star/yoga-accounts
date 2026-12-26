"use client";

import { useEffect, useState } from "react";
import { forgetDevice, pushStatus, syncPush, turnOffPush, turnOnPush, type PushStatus } from "@/lib/push-client";

const LATER_KEY = "push_prompt_later";
const ASK_AGAIN_MS = 3 * 86400_000;
const primary = "press w-full rounded-xl bg-gradient-to-b from-saffron-500 to-saffron-600 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-70";

function IosSteps() {
  return (
    <ol className="list-decimal space-y-1 pl-5 text-sm text-stone-700">
      <li>Open this page in <b>Safari</b>.</li>
      <li>Tap <b>Share</b> (square with an arrow), then <b>Add to Home Screen</b>.</li>
      <li>Open YOGA from your Home Screen and tap <b>Turn on notifications</b>.</li>
    </ol>
  );
}

/**
 * Notifications are on by default. Once the phone has allowed them, every visit quietly keeps this device
 * registered. Until then, this card asks up front (phones only show their own question after a tap).
 * It has no backdrop on purpose, so the rest of the app stays usable while it shows.
 */
export function PushByDefault({ publicKey }: { publicKey: string }) {
  const [ask, setAsk] = useState<"ask" | "ios-install" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
    if (!publicKey) return;
    const status = pushStatus();
    if (status === "on") syncPush(publicKey).catch((e) => console.warn("push sync failed", e));
    const later = Number(localStorage.getItem(LATER_KEY) || 0);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- only the browser knows the permission
    if ((status === "ask" || status === "ios-install") && Date.now() - later > ASK_AGAIN_MS) setAsk(status);
  }, [publicKey]);

  function later() {
    localStorage.setItem(LATER_KEY, String(Date.now()));
    setAsk(null);
  }

  async function enable() {
    setBusy(true);
    setError("");
    try {
      const status = await turnOnPush(publicKey);
      if (status === "on") setAsk(null);
      else later(); // they said no to the phone's question
    } catch {
      setError("Couldn't turn on notifications. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  if (!ask) return null;
  return (
    <section aria-label="Turn on notifications" className="animate-rise fixed inset-x-4 bottom-[calc(6rem+env(safe-area-inset-bottom))] z-40 mx-auto max-w-md space-y-3 rounded-3xl border border-stone-200 bg-white p-4 shadow-[0_20px_50px_-15px_rgb(28_39_64/0.55)]">
      <div>
        <p className="font-semibold text-peacock-800">Get rent and payment alerts on your phone</p>
        <p className="text-sm text-stone-600">{ask === "ask" ? "Tap below, then tap Allow when your phone asks." : "iPhones need the app on the Home Screen first:"}</p>
      </div>
      {ask === "ask" ? <button onClick={enable} disabled={busy} className={primary}>{busy ? "Turning on…" : "Turn on notifications"}</button> : <IosSteps />}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <button onClick={later} className="w-full py-1 text-sm text-stone-500">Not now</button>
    </section>
  );
}

/** On the Alerts page: shows whether this device gets notifications, with on, off and test buttons. */
export function PushSetup({ publicKey }: { publicKey: string }) {
  const [status, setStatus] = useState<PushStatus | "loading">("loading");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");

  // eslint-disable-next-line react-hooks/set-state-in-effect -- only the browser knows the permission
  useEffect(() => { setStatus(pushStatus()); }, []);

  async function run(fn: () => Promise<string | void>, failed: string) {
    setBusy(true);
    setNote("");
    try { setNote((await fn()) || ""); } catch { setNote(failed); } finally { setStatus(pushStatus()); setBusy(false); }
  }

  const enable = () => run(async () => { await turnOnPush(publicKey); }, "Couldn't turn on notifications. Please try again.");
  const disable = () => run(turnOffPush, "Couldn't turn off notifications. Please try again.");
  const test = () => run(async () => {
    const send = () => fetch("/api/push/test", { method: "POST" });
    await syncPush(publicKey);
    let res = await send();
    if (!res.ok) { // the phone's registration has gone stale: make a new one and try once more
      await syncPush(publicKey, true);
      res = await send();
    }
    if (!res.ok) throw new Error();
    return "Test sent. It should arrive in a few seconds.";
  }, "Couldn't send a test. Please try again.");

  if (status === "loading") return <p className="text-sm text-stone-500">Checking…</p>;
  if (status === "ios-install") {
    return (
      <div className="space-y-2">
        <p className="text-sm font-medium">On iPhone, add the app to your Home Screen first:</p>
        <IosSteps />
        <p className="text-xs text-stone-500">Needs iOS 16.4 or later. Until then you&apos;ll still get reminders by email.</p>
      </div>
    );
  }
  if (status === "unsupported") return <p className="text-sm text-stone-600">This browser can&apos;t show notifications. Open the app in Chrome (or from your Home Screen) instead. You&apos;ll still get reminders by email and here in the app.</p>;
  if (status === "denied") return <p className="text-sm text-stone-600">Notifications are blocked on this phone. Open your phone&apos;s Settings, then Apps, then YOGA (or Chrome), then Notifications, and allow them. Then open the app again.</p>;
  return (
    <div className="space-y-2">
      {status === "on" ? (
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm text-emerald-700">Notifications are on for this device.</span>
          <button onClick={test} disabled={busy} className="rounded-lg border border-stone-300 px-2.5 py-1 text-xs disabled:opacity-60">Send a test</button>
          <button onClick={disable} disabled={busy} className="text-xs text-stone-500 underline disabled:opacity-60">Turn off</button>
        </div>
      ) : (
        <button onClick={enable} disabled={busy} className={primary}>Turn on notifications</button>
      )}
      {note && <p role="status" className="text-sm text-stone-600">{note}</p>}
    </div>
  );
}

/** Wraps the log out form: a phone nobody is logged in on shouldn't keep getting that person's alerts. */
export function ForgetDeviceOnSubmit({ children }: { children: React.ReactNode }) {
  return <div onSubmit={() => { forgetDevice().catch(() => {}); }}>{children}</div>;
}
