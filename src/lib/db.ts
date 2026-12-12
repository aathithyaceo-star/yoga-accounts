import postgres from "postgres";

type Sql = ReturnType<typeof postgres>;
const globalForDb = globalThis as unknown as { __yogaSql?: Sql };

function create(): Sql {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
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
