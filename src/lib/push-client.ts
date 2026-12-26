// Browser side of phone notifications: one place that knows whether this device can get them,
// and that keeps its registration on the server up to date.

export type PushStatus = "on" | "off" | "ask" | "denied" | "ios-install" | "unsupported";

/** Set when someone turns notifications off on this device, so the app doesn't turn them on again by itself. */
const OFF_KEY = "push_off";

export function pushStatus(): PushStatus {
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (/macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
  if (ios && !standalone) return "ios-install"; // Apple only allows it for apps on the Home Screen
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return "unsupported";
  if (Notification.permission === "denied") return "denied";
  if (localStorage.getItem(OFF_KEY)) return "off";
  return Notification.permission === "granted" ? "on" : "ask";
}

function keyBytes(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

function sameKey(a: ArrayBuffer | null | undefined, b: Uint8Array) {
  if (!a) return true; // the browser doesn't say, so assume it's fine
  const x = new Uint8Array(a);
  return x.length === b.length && x.every((v, i) => v === b[i]);
}

/**
 * Registers this device with the push service and tells the server. Needs permission already granted.
 * Safe to call on every visit: phones sometimes replace or drop a registration, and this repairs it.
 */
export async function syncPush(publicKey: string, renew = false): Promise<void> {
  await navigator.serviceWorker.register("/sw.js");
  const reg = await navigator.serviceWorker.ready;
  const key = keyBytes(publicKey);
  let sub = await reg.pushManager.getSubscription();
  if (sub && (renew || !sameKey(sub.options?.applicationServerKey, key))) {
    await sub.unsubscribe();
    sub = null;
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  const res = await fetch("/api/push/subscribe", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(sub) });
  if (!res.ok) throw new Error(`subscribe failed: ${res.status}`);
}

/** Asks the phone for permission (must be called from a tap) and registers the device. */
export async function turnOnPush(publicKey: string): Promise<PushStatus> {
  await Notification.requestPermission();
  localStorage.removeItem(OFF_KEY);
  const status = pushStatus();
  if (status === "on") await syncPush(publicKey);
  return status;
}

/** Forgets this device on the server. */
export async function forgetDevice(): Promise<void> {
  if (!("serviceWorker" in navigator)) return;
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager?.getSubscription();
  if (!sub) return;
  await fetch("/api/push/subscribe", { method: "DELETE", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }) });
  await sub.unsubscribe();
}

export async function turnOffPush(): Promise<void> {
  localStorage.setItem(OFF_KEY, "1");
  await forgetDevice();
}
