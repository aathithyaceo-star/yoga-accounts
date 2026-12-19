"use client"; // Error boundaries must be Client Components

/** Last resort when even the app's frame fails. Has its own <html>, so it uses plain inline styles. */
export default function GlobalError({ retry }: { error: Error & { digest?: string }; retry: () => void }) {
  const btn = { flex: 1, padding: "12px 16px", borderRadius: 16, fontSize: 14, fontWeight: 600, border: "1px solid #d6d3d1" } as const;
  return (
    <html lang="en">
      <body style={{ margin: 0, fontFamily: "system-ui, sans-serif", background: "#f7f6f2", color: "#2a1f17" }}>
        <main style={{ maxWidth: 420, margin: "0 auto", minHeight: "100dvh", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: 24, textAlign: "center" }}>
          <title>YOGA Accounts</title>
          <div style={{ fontSize: 40 }}>🪷</div>
          <h1 style={{ fontSize: 22, color: "#2b3a57", margin: "12px 0 4px" }}>Something didn&apos;t load</h1>
          <p style={{ fontSize: 14, color: "#57534e" }}>This is usually a weak connection. Please try again.</p>
          <div style={{ display: "flex", gap: 12, width: "100%", marginTop: 24 }}>
            <button onClick={() => retry()} style={{ ...btn, background: "#e06c0b", color: "#fff", borderColor: "#e06c0b" }}>Try again</button>
            <button onClick={() => location.reload()} style={{ ...btn, background: "#fff" }}>Reload app</button>
          </div>
        </main>
      </body>
    </html>
  );
}
