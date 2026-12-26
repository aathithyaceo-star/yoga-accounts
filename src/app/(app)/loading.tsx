"use client";

import { useEffect, useState } from "react";
import { useSlowWatch } from "@/components/diag";

export default function Loading() {
  const [slow, setSlow] = useState(false);
  useSlowWatch(true, "slow-load");
  useEffect(() => { const t = setTimeout(() => setSlow(true), 12_000); return () => clearTimeout(t); }, []);
  return (
    <div className="space-y-4 pt-2" aria-busy>
      {slow && (
        <div className="animate-rise flex items-center gap-3 rounded-2xl bg-amber-50 p-3 text-sm text-amber-900">
          <span className="flex-1">This is taking longer than usual.</span>
          <button onClick={() => location.reload()} className="press rounded-xl bg-amber-600 px-3 py-1.5 font-semibold text-white">Reload</button>
        </div>
      )}
      <div className="skeleton h-44" />
      <div className="grid grid-cols-4 gap-3">{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton h-20" />)}</div>
      <div className="skeleton h-64" />
    </div>
  );
}
