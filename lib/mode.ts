/**
 * One codebase, two deployments. NEXT_PUBLIC_APP_MODE is baked in at build time:
 *  - "report"  : public site for citizens (report + live tracking, no login)
 *  - "console" : staff site for NGOs / vets / admin (server-enforced sign-in)
 *  - "all"     : everything on one origin (local development)
 */
export type AppMode = "report" | "console" | "all";

const raw = process.env.NEXT_PUBLIC_APP_MODE;
export const APP_MODE: AppMode = raw === "report" || raw === "console" ? raw : "all";
export const REPORT_URL = process.env.NEXT_PUBLIC_REPORT_URL ?? "";
export const CONSOLE_URL = process.env.NEXT_PUBLIC_CONSOLE_URL ?? "";
