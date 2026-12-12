import { db } from "@/lib/db";

export async function adminCounts(): Promise<Record<string, number>> {
  const [r] = await db()<{ p: number; c: number }[]>`
    select (select count(*)::int from payments where status = 'pending') as p,
           (select count(*)::int from reimbursements where status = 'pending') as c`;
  return { "/admin/payments": r.p, "/admin/claims": r.c };
}
