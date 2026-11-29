import { NextResponse, type NextRequest } from "next/server";

const mode = process.env.NEXT_PUBLIC_APP_MODE;

const REPORT_ALLOWED = [/^\/$/, /^\/report(\/|$)/, /^\/track(\/|$)/, /^\/animal\//, /^\/api\/(reports|triage|public|animals|photos|geo)(\/|$)/];
const CONSOLE_ALLOWED = [/^\/$/, /^\/(login|register|account)$/, /^\/(ngo|vet|admin)$/, /^\/track\//, /^\/animal\//, /^\/api\/(auth|console|cron|photos|animals|geo)(\/|$)/];

/** Each deployment only exposes its own half of the product, even though both ship the same code. */
export function proxy(req: NextRequest) {
  const allowed = mode === "report" ? REPORT_ALLOWED : mode === "console" ? CONSOLE_ALLOWED : null;
  if (allowed && !allowed.some((re) => re.test(req.nextUrl.pathname))) {
    return new NextResponse("Not found", { status: 404 });
  }
  return NextResponse.next();
}

export const config = { matcher: ["/((?!_next/|maplibre/|favicon.ico|robots.txt).*)"] };
