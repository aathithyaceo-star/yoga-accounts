"use client"; // Error boundaries must be Client Components

import { useEffect } from "react";
import { report } from "@/components/diag";

/**
 * Shown instead of a blank or stuck screen when a page fails to load (for example the network
 * dropped or the server timed out). The app on the Home Screen has no reload button, so offer both.
 */
export default function Error({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => { console.error(error); report({ kind: "error-screen", detail: `${error.message?.slice(0, 200)}${error.digest ? ` · digest ${error.digest}` : ""}` }); }, [error]);
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center px-6 text-center">
      <span className="mb-3 text-4xl">🪷</span>
      <h1 className="text-2xl text-peacock-800">Something didn&apos;t load</h1>
      <p className="mt-2 text-sm text-stone-600">This is usually a weak connection. Please try again.</p>
      <div className="mt-6 flex w-full gap-3">
        <button onClick={() => retry()} className="press flex-1 rounded-2xl bg-gradient-to-b from-saffron-500 to-saffron-600 px-4 py-3 text-sm font-semibold text-white">Try again</button>
        <button onClick={() => location.reload()} className="press flex-1 rounded-2xl border border-stone-300 bg-white px-4 py-3 text-sm font-semibold text-stone-800">Reload app</button>
      </div>
    </main>
  );
}
