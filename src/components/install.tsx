"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
type W = Window & { __installPrompt?: InstallEvent | null };

const noSubscribe = () => () => {};
const DISMISS_KEY = "install_banner_dismissed";

function standalone() {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
}

/** Chrome's install offer. It is caught by a script in the page head (it can fire before React starts). */
function useInstallPrompt() {
  const [evt, setEvt] = useState<InstallEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  useEffect(() => {
    const sync = () => { setEvt((window as W).__installPrompt ?? null); setInstalled(standalone()); };
    sync();
    window.addEventListener("installprompt-ready", sync);
    window.addEventListener("appinstalled", sync);
    return () => { window.removeEventListener("installprompt-ready", sync); window.removeEventListener("appinstalled", sync); };
  }, []);
  async function install() {
    if (!evt) return false;
    await evt.prompt();
    const { outcome } = await evt.userChoice;
    (window as W).__installPrompt = null;
    setEvt(null);
    if (outcome === "accepted") setInstalled(true);
    return outcome === "accepted";
  }
  return { canInstall: Boolean(evt) && !installed, installed, install };
}

const btn = "press rounded-xl bg-gradient-to-b from-saffron-500 to-saffron-600 px-4 py-2 text-sm font-semibold text-white";

/** Small banner at the top of the app, only when the phone offers installing and it wasn't dismissed. */
export function InstallBanner() {
  const { canInstall, install } = useInstallPrompt();
  const [dismissedNow, setDismissedNow] = useState(false);
  const dismissedBefore = useSyncExternalStore(noSubscribe,
    () => Date.now() - Number(localStorage.getItem(DISMISS_KEY) || 0) < 14 * 86400_000, () => true);
  if (!canInstall || dismissedBefore || dismissedNow) return null;
  return (
    <div className="animate-rise mb-4 flex items-center gap-3 rounded-2xl border border-white/80 bg-white/90 p-3 shadow-sm">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/icon-192.png" alt="" className="h-10 w-10 rounded-xl" />
      <p className="min-w-0 flex-1 text-sm text-stone-700">Add YOGA to your Home Screen for quick access and notifications.</p>
      <button onClick={() => { localStorage.setItem(DISMISS_KEY, String(Date.now())); setDismissedNow(true); }} className="text-xs text-stone-500" aria-label="Not now">Not now</button>
      <button onClick={install} className={btn}>Install</button>
    </div>
  );
}

/** On the Profile page: an Install button when possible, otherwise the steps for the phone's browser. */
export function InstallCard() {
  const { canInstall, installed, install } = useInstallPrompt();
  const ios = useSyncExternalStore(noSubscribe, () => /iphone|ipad|ipod/i.test(navigator.userAgent), () => false);
  if (installed) return <p className="text-sm text-emerald-700">The app is installed on this phone.</p>;
  if (canInstall) return <button onClick={install} className={`${btn} w-full py-2.5`}>Install the app</button>;
  return ios ? (
    <p className="text-sm text-stone-700">In <b>Safari</b>, tap <b>Share</b> (square with an arrow), then <b>Add to Home Screen</b>.</p>
  ) : (
    <div className="space-y-1 text-sm text-stone-700">
      <p>In <b>Chrome</b>, tap the <b>⋮</b> menu (top right), then <b>Add to Home screen</b> or <b>Install app</b>.</p>
      <p className="text-xs text-stone-500">If you don&apos;t see it: open this page in Chrome itself (not inside WhatsApp or Gmail), and make sure you aren&apos;t in an Incognito tab.</p>
    </div>
  );
}
