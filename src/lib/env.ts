import { createHash } from "node:crypto";

/**
 * All configuration in one place. Works with plain variables (see .env.example) or with the ones the
 * Vercel <-> Supabase integration adds automatically (POSTGRES_URL, SUPABASE_URL, SUPABASE_JWT_SECRET ...),
 * so nobody has to copy passwords or keys by hand.
 */
export function databaseUrl(): string {
  const raw = process.env.DATABASE_URL ?? process.env.POSTGRES_URL ?? "";
  if (!raw) throw new Error("DATABASE_URL (or POSTGRES_URL) is not set");
  // Keep only parameters postgres.js understands; the integration adds extras like supa=base-pooler.x
  const u = new URL(raw);
  for (const k of [...u.searchParams.keys()]) if (k !== "sslmode") u.searchParams.delete(k);
  return u.toString();
}

export function sessionSecret(): string {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  const base = process.env.SUPABASE_JWT_SECRET ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base) throw new Error("SESSION_SECRET is not set");
  return createHash("sha256").update(`yoga-session:${base}`).digest("hex");
}

export function appUrl(): string {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/$/, "");
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  return "";
}

export function supabase(): { url: string; key: string } | null {
  const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return url && key ? { url: url.replace(/\/$/, ""), key } : null;
}
