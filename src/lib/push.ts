import * as webpush from "web-push";
import { db } from "./db";
import { appUrl } from "./env";

let keysPromise: Promise<{ publicKey: string; privateKey: string }> | null = null;

/**
 * Phone-notification keys. Taken from env if set; otherwise made once and kept in the database,
 * so nothing has to be configured by hand.
 */
export function vapidKeys(): Promise<{ publicKey: string; privateKey: string }> {
  keysPromise ??= (async () => {
    if (process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
      return { publicKey: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY };
    }
    const sql = db();
    const [row] = await sql<{ value: { publicKey: string; privateKey: string } }[]>`select value from settings where key = 'vapid_keys'`;
    if (row?.value?.publicKey) return row.value;
    const fresh = webpush.generateVAPIDKeys();
    await sql`insert into settings (key, value) values ('vapid_keys', ${sql.json(fresh)}) on conflict (key) do nothing`;
    const [again] = await sql<{ value: { publicKey: string; privateKey: string } }[]>`select value from settings where key = 'vapid_keys'`;
    return again.value;
  })().catch((e) => { keysPromise = null; throw e; });
  return keysPromise;
}

async function setup() {
  const k = await vapidKeys();
  // Push services want a real contact for the sender; the app's own address is one.
  const site = appUrl();
  const subject = process.env.VAPID_SUBJECT ?? (site.startsWith("https://") ? site : "mailto:yoga-accounts@example.com");
  webpush.setVapidDetails(subject, k.publicKey, k.privateKey);
}

export type PushPayload = { title: string; body: string; url: string };

/** Sends to every device the member registered. Returns how many devices got it. */
export async function pushToMember(memberId: string, payload: PushPayload): Promise<number> {
  await setup();
  const sql = db();
  const subs = await sql<{ id: string; endpoint: string; p256dh: string; auth: string }[]>`
    select id, endpoint, p256dh, auth from push_subscriptions where member_id = ${memberId}`;
  // High urgency: Android otherwise holds messages back while the phone is asleep.
  // All devices at once, each with a timeout, so one dead phone can't hold up the rest.
  const results = await Promise.all(subs.map(async (s) => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload), { TTL: 86400, urgency: "high", timeout: 10_000 });
      return 1;
    } catch (e: unknown) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) await sql`delete from push_subscriptions where id = ${s.id}`;
      else console.error("push failed", code, e);
      return 0;
    }
  }));
  return results.reduce<number>((a, b) => a + b, 0);
}
