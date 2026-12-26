import { db, ensureSchema } from "@/lib/db";

export async function adminCounts(): Promise<Record<string, number>> {
  await ensureSchema();
  const [r] = await db()<{ p: number; c: number; r: number; s: number }[]>`
    select (select count(*)::int from payments where status = 'pending') as p,
           (select count(*)::int from reimbursements where status = 'pending') as c,
           (select count(*)::int from rent_requests where status = 'pending') as r,
           (select count(*)::int from signup_requests where status = 'pending') as s`;
  return { "/admin/payments": r.p, "/admin/claims": r.c, "/admin/rent-requests": r.r, "/admin/members": r.s };
}
