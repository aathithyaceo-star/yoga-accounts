import postgres from "postgres";
import { databaseUrl } from "./env";

type Sql = ReturnType<typeof postgres>;
const globalForDb = globalThis as unknown as { __yogaSql?: Sql };

function create(): Sql {
  const url = databaseUrl();
  return postgres(url, {
    prepare: false, // required for Supabase's transaction pooler
    max: Number(process.env.DB_POOL_MAX ?? 5),
    idle_timeout: 20,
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
  if (!globalForDb.__yogaSql) globalForDb.__yogaSql = create();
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
