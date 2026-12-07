const isConsole = process.env.NEXT_PUBLIC_APP_MODE === "console";

// Strict-but-compatible CSP. Next.js needs inline bootstrap scripts; MapLibre needs blob: workers/images and the
// tile/glyph/sprite hosts. Everything else (frames, plugins, base URI, form targets) is locked down.
const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://va.vercel-scripts.com https://challenges.cloudflare.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://tiles.openfreemap.org https://server.arcgisonline.com",
  "font-src 'self' data:",
  "connect-src 'self' https://tiles.openfreemap.org https://server.arcgisonline.com https://vitals.vercel-insights.com https://va.vercel-scripts.com https://challenges.cloudflare.com",
  "worker-src 'self' blob:",
  "child-src blob: https://challenges.cloudflare.com",
  "frame-src https://challenges.cloudflare.com",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "upgrade-insecure-requests",
].join("; ");

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  headers: async () => [
    {
      source: "/(.*)",
      headers: [
        { key: "Content-Security-Policy", value: csp },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "geolocation=(self), camera=(), microphone=(), payment=()" },
        { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
        ...(isConsole ? [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] : []),
      ],
    },
    {
      // The service worker must always be revalidated so a bad version can never stick.
      source: "/sw.js",
      headers: [
        { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
        { key: "Service-Worker-Allowed", value: "/" },
      ],
    },
  ],
};
export default nextConfig;
