import postgres from "postgres";
import { attachDatabasePool } from "@vercel/functions";
import { databaseUrl } from "./env";

type Sql = ReturnType<typeof postgres>;
const globalForDb = globalThis as unknown as { __yogaSql?: Sql };

function create(): Sql {
  const url = databaseUrl();
  return postgres(url, {
    prepare: false, // required for Supabase's transaction pooler
    max: Number(process.env.DB_POOL_MAX ?? 5),
    // Short-lived connections. A Vercel function is frozen between requests; a connection left open
    // across a freeze can be dead when the function wakes, and the next query then hangs. Closing
    // idle connections quickly (and attachDatabasePool below) avoids reusing such a connection.
    idle_timeout: 5,
    max_lifetime: 60 * 5,
    // Fail fast instead of leaving the page spinning when the database can't be reached.
    connect_timeout: 10,
    // Supabase's pooler (Supavisor, port 6543) can hang on pipelined queries in transaction mode: the
    // queries are sent but the answers never arrive, so the page waits forever. One query at a time per
    // connection avoids that (postgres.js README, "Supabase"). Pages that run queries side by side still
    // get up to `max` connections.
    max_pipeline: 1,
    // Backstop for a database or network that goes silent: give up on a query after 10 s (the pool then
    // reconnects) so the person sees "Something didn't load / Try again" instead of a frozen screen.
    query_timeout: 10,
    types: {
      // numeric -> JS number (amounts are small, 2 decimals)
      numeric: { to: 1700, from: [1700], serialize: (x: number) => String(x), parse: (x: string) => Number(x) },
      // date -> 'YYYY-MM-DD' string, no timezone surprises
      date: { to: 1082, from: [1082], serialize: (x: string) => x, parse: (x: string) => x },
    },
  });
}

/** Lazily created so that builds don't need a database. */
export function db(): Sql {
  if (!globalForDb.__yogaSql) {
    globalForDb.__yogaSql = create();
    // On Vercel: keeps the function alive until idle connections are closed, so none are left
    // half-open when it is suspended. Does nothing elsewhere.
    attachDatabasePool(globalForDb.__yogaSql);
  }
  return globalForDb.__yogaSql;
}

let schemaReady: Promise<void> | null = null;

/**
 * Creates the tables on a brand-new database (first visit after deploying), and adds the first admin
 * from FIRST_ADMIN_EMAIL. Does nothing once the tables exist.
 */
export function ensureSchema(): Promise<void> {
  schemaReady ??= (async () => {
    const sql = db();
    const [r] = await sql<{ t: string | null }[]>`select to_regclass('public.members')::text as t`;
    if (!r.t) {
      const { readFile } = await import("node:fs/promises");
      const path = await import("node:path");
      const file = await readFile(path.join(process.cwd(), "db/migrations/001_init.sql"), "utf8");
      await sql.unsafe(file);
    }
    const admin = (process.env.FIRST_ADMIN_EMAIL ?? "").trim().toLowerCase();
    if (admin) {
      await sql`insert into members (email, name, is_resident, is_admin)
                select ${admin}, ${process.env.FIRST_ADMIN_NAME ?? "Admin"}, true, true
                where not exists (select 1 from members)`;
    }
  })().catch((e) => { schemaReady = null; throw e; });
  return schemaReady;
}
