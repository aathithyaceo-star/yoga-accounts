import type { Instrumentation } from "next";

/** Server errors (pages, actions, API routes) go to Admin > Diagnostics as well as the Vercel logs. */
export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const e = err as Error & { digest?: string; code?: string; cause?: { code?: string } };
  const detail = [e?.code, e?.cause?.code, e?.message, e?.digest && `digest ${e.digest}`, context.routeType].filter(Boolean).join(" · ");
  const { recordDiag } = await import("./lib/diag");
  await recordDiag({ kind: "server-error", page: `${request.method} ${request.path}`, detail });
};
