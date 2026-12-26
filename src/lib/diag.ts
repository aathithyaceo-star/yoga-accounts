import "server-only";
import { db } from "./db";

/**
 * A small log of problems seen on people's phones and on the server (freezes, slow loads, errors),
 * kept in the database so the accounts team can see what happened under Admin > Diagnostics.
 */
export type DiagEvent = { kind: string; page?: string; detail?: string; ms?: number | null; member_id?: string | null; ua?: string };

let tableReady: Promise<void> | null = null;
function ensureTable() {
  tableReady ??= db()`
    create table if not exists diag_events (
      id bigserial primary key,
      at timestamptz not null default now(),
      kind text not null,
      page text not null default '',
      detail text not null default '',
      ms integer,
      member_id uuid,
      ua text not null default ''
    )`.then(() => undefined).catch((e) => { tableReady = null; throw e; });
  return tableReady;
}

const clip = (v: unknown, n: number) => String(v ?? "").slice(0, n);

// Events that couldn't be saved (usually because the database itself was failing); saved with the next one.
// Kept on globalThis: the server-error hook and the API route are bundled separately but share one process.
const g = globalThis as unknown as { __yogaDiagUnsaved?: (DiagEvent & { at: string })[] };
const unsaved = (g.__yogaDiagUnsaved ??= []);

export async function recordDiag(e: DiagEvent): Promise<void> {
  // Always in the Vercel logs too, in case the database is the thing that's failing.
  console.warn("[diag]", e.kind, e.page ?? "", e.ms ?? "", clip(e.detail, 300));
  unsaved.push({ ...e, at: new Date().toISOString() });
  if (unsaved.length > 50) unsaved.shift();
  try {
    await ensureTable();
    while (unsaved.length) {
      const x = unsaved[0];
      const ms = Number.isFinite(Number(x.ms)) && x.ms !== null ? Math.round(Number(x.ms)) : null;
      await db()`insert into diag_events (at, kind, page, detail, ms, member_id, ua)
                 values (${x.at}, ${clip(x.kind, 40)}, ${clip(x.page, 200)}, ${clip(x.detail, 2000)}, ${ms}, ${x.member_id ?? null}, ${clip(x.ua, 300)})`;
      unsaved.shift();
    }
    // Keep it small: only the latest 2,000 events.
    if (Math.random() < 0.05) await db()`delete from diag_events where id < (select max(id) - 2000 from diag_events)`;
  } catch (err) {
    console.error("[diag] could not save", err);
  }
}

export async function recentDiag(limit = 150) {
  await ensureTable();
  return db()<{ id: string; at: Date; kind: string; page: string; detail: string; ms: number | null; ua: string; name: string | null }[]>`
    select d.id, d.at, d.kind, d.page, d.detail, d.ms, d.ua, m.name
      from diag_events d left join members m on m.id = d.member_id
     order by d.id desc limit ${limit}`;
}
