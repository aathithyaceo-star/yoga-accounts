"use client";

import { useEffect, useState } from "react";

export function RegisterServiceWorker() {
  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);
  return null;
}

function urlBase64ToUint8Array(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

type Status = "loading" | "on" | "off" | "denied" | "ios-install" | "unsupported";

/** Turns on phone notifications. On iPhone, explains Add to Home Screen first (Apple's rule). */
export function PushSetup({ publicKey }: { publicKey: string }) {
  const [status, setStatus] = useState<Status>("loading");
  const [error, setError] = useState("");

  useEffect(() => {
    (async () => {
      const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
      const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
      if (ios && !standalone) return setStatus("ios-install");
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !publicKey) return setStatus("unsupported");
      if (Notification.permission === "denied") return setStatus("denied");
      const reg = await navigator.serviceWorker.ready;
      setStatus((await reg.pushManager.getSubscription()) ? "on" : "off");
    })().catch(() => setStatus("unsupported"));
  }, [publicKey]);

  async function enable() {
    setError("");
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") return setStatus(perm === "denied" ? "denied" : "off");
      const reg = await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(publicKey) }));
      const res = await fetch("/api/push/subscribe", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(sub) });
      if (!res.ok) throw new Error();
      setStatus("on");
    } catch {
      setError("Couldn't turn on notifications. Please try again.");
    }
  }

  async function test() {
    const res = await fetch("/api/push/test", { method: "POST" });
    setError(res.ok ? "Test sent. It should arrive in a few seconds." : "Couldn't send a test.");
  }

  if (status === "loading") return <p className="text-sm text-stone-500">Checking…</p>;
  if (status === "ios-install") {
    return (
      <div className="space-y-2 text-sm">
        <p className="font-medium">On iPhone, add the app to your Home Screen first:</p>
        <ol className="list-decimal space-y-1 pl-5 text-stone-700">
          <li>Open this page in <b>Safari</b>.</li>
          <li>Tap the <b>Share</b> button (square with an arrow).</li>
          <li>Tap <b>Add to Home Screen</b>, then <b>Add</b>.</li>
          <li>Open YOGA from your Home Screen and come back here.</li>
        </ol>
        <p className="text-xs text-stone-500">Needs iOS 16.4 or later. Until then you&apos;ll still get reminders by email.</p>
      </div>
    );
  }
  if (status === "unsupported") return <p className="text-sm text-stone-600">This browser can&apos;t show notifications. You&apos;ll still get reminders by email and here in the app.</p>;
  if (status === "denied") return <p className="text-sm text-stone-600">Notifications are blocked for this site. Allow them in your browser or phone settings, then reload.</p>;
  return (
    <div className="space-y-2">
      {status === "on" ? (
        <div className="flex items-center gap-3">
          <span className="text-sm text-emerald-700">Notifications are on for this device.</span>
          <button onClick={test} className="rounded-lg border border-stone-300 px-2.5 py-1 text-xs">Send a test</button>
        </div>
      ) : (
        <button onClick={enable} className="w-full rounded-xl bg-saffron-600 px-4 py-2.5 text-sm font-semibold text-white">Turn on notifications</button>
      )}
      {error && <p className="text-sm text-stone-600">{error}</p>}
    </div>
  );
}
