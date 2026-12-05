import { NextResponse, type NextRequest } from "next/server";

const mode = process.env.NEXT_PUBLIC_APP_MODE;

const REPORT_ALLOWED = [/^\/$/, /^\/report(\/|$)/, /^\/track(\/|$)/, /^\/animal\//, /^\/(privacy|terms|offline)$/, /^\/api\/(reports|triage|public|animals|photos|geo|health)(\/|$)/];
const CONSOLE_ALLOWED = [/^\/$/, /^\/(login|register|account|forgot|reset|privacy|terms)$/, /^\/(ngo|vet|admin|volunteer)$/, /^\/volunteer\/join$/, /^\/track\//, /^\/animal\//, /^\/api\/(auth|console|cron|photos|animals|geo|health)(\/|$)/];

/** Each deployment only exposes its own half of the product, even though both ship the same code. */
export function proxy(req: NextRequest) {
  const allowed = mode === "report" ? REPORT_ALLOWED : mode === "console" ? CONSOLE_ALLOWED : null;
  if (allowed && !allowed.some((re) => re.test(req.nextUrl.pathname))) {
    return new NextResponse("Not found", { status: 404 });
  }
  return NextResponse.next();
}

export const config = { matcher: ["/((?!_next/|maplibre/|icons/|favicon.ico|robots.txt|sitemap.xml|sw.js|manifest.webmanifest).*)"] };
