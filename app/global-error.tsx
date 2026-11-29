"use client";

/** Last-resort boundary: renders without the app shell or Tailwind, so it must be self-contained. */
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", background: "#f6f8f7", color: "#0f1a2b", display: "grid", placeItems: "center", minHeight: "100vh", margin: 0 }}>
        <div style={{ maxWidth: 420, textAlign: "center", padding: 24 }}>
          <h1 style={{ fontSize: 24, margin: "0 0 8px" }}>JeevRaksha is temporarily unavailable</h1>
          <p style={{ color: "#64748b", lineHeight: 1.5 }}>Please try again in a moment. If an animal needs urgent help, call your local animal helpline or nearest veterinarian.</p>
          <button onClick={reset} style={{ marginTop: 16, background: "#157c52", color: "#fff", border: 0, borderRadius: 12, padding: "12px 20px", fontWeight: 600, cursor: "pointer" }}>
            Try again
          </button>
        </div>
      </body>
    </html>
  );
}
