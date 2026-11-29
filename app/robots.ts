import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const consoleSite = process.env.NEXT_PUBLIC_APP_MODE === "console";
  const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  if (consoleSite) return { rules: { userAgent: "*", disallow: "/" } };
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/track/", "/animal/"] },
    ...(host ? { sitemap: `https://${host}/sitemap.xml` } : {}),
  };
}
