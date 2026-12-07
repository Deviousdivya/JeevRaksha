import { log, notifyOps } from "./lib/log.ts";

/** Called by Next.js for every unhandled server error: logs it as structured JSON and alerts the ops webhook. */
export async function onRequestError(
  err: unknown,
  request: { path: string; method: string },
  context: { routerKind: string; routePath: string; routeType: string },
): Promise<void> {
  const e = err as Error & { digest?: string };
  log("error", "unhandled request error", {
    route: context.routePath,
    type: context.routeType,
    method: request.method,
    digest: e.digest,
    error: e.message,
    stack: e.stack?.split("\n").slice(0, 6).join(" | "),
  });
  await notifyOps(`JeevRaksha error on ${request.method} ${context.routePath}: ${e.message}`);
}
