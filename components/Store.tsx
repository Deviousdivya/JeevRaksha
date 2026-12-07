"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { APP_MODE } from "@/lib/mode";
import type { StaffSession } from "@/lib/session";
import type { AppState } from "@/lib/types";

const EMPTY: AppState = { cases: [], orgs: [], notifications: [], audit: [] };
const POLL_MS = 4000;

export interface ActResult {
  ok: boolean;
  error?: string;
  data?: Record<string, unknown>;
}

interface Ctx {
  /** role-scoped snapshot from the server; refreshed every few seconds */
  state: AppState;
  ready: boolean;
  now: number;
  session: StaffSession | null;
  act: (body: Record<string, unknown>) => Promise<ActResult>;
  login: (email: string, password: string) => Promise<string | null>;
  register: (payload: Record<string, unknown>) => Promise<string | null>;
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
}

const StoreCtx = createContext<Ctx | null>(null);

export function useStore(): Ctx {
  const c = useContext(StoreCtx);
  if (!c) throw new Error("useStore outside provider");
  return c;
}

async function post(url: string, body: unknown): Promise<{ ok: boolean; status: number; json: Record<string, unknown> }> {
  try {
    const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return { ok: r.ok, status: r.status, json: await r.json().catch(() => ({})) };
  } catch {
    return { ok: false, status: 0, json: { error: "Network error - please try again" } };
  }
}

/** Server-backed staff store. On the public report site it stays idle and never calls staff APIs. */
export function StoreProvider({ children }: { children: React.ReactNode }) {
  const staffSite = APP_MODE !== "report";
  const [state, setState] = useState<AppState>(EMPTY);
  const [session, setSession] = useState<StaffSession | null>(null);
  const [ready, setReady] = useState(!staffSite);
  const [now, setNow] = useState(() => Date.now());
  const busy = useRef(false);
  /** Polling pauses while signed out (a 401) and resumes after login/registration. */
  const polling = useRef(true);
  /** ETag of the last snapshot, so an unchanged poll is a cheap 304 that does not re-render anything. */
  const etag = useRef<string | null>(null);

  const refresh = useCallback(async () => {
    if (!staffSite || busy.current || document.hidden || !polling.current) return;
    busy.current = true;
    try {
      const r = await fetch("/api/console/state", { cache: "no-store", headers: etag.current ? { "If-None-Match": etag.current } : undefined });
      if (r.status === 304) {
        /* nothing changed */
      } else if (r.status === 401) {
        etag.current = null;
        polling.current = false;
        setSession(null);
        setState(EMPTY);
      } else if (r.ok) {
        etag.current = r.headers.get("ETag");
        const d = await r.json();
        setSession(d.session);
        setState(d.snapshot);
      }
    } catch {
      /* transient network error: keep the last snapshot and retry on the next tick */
    } finally {
      busy.current = false;
      setReady(true);
    }
  }, [staffSite]);

  useEffect(() => {
    if (!staffSite) return;
    refresh();
    const poll = setInterval(refresh, POLL_MS);
    const onVis = () => !document.hidden && refresh();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(poll);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [staffSite, refresh]);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const act = useCallback(async (body: Record<string, unknown>): Promise<ActResult> => {
    const r = await post("/api/console/act", body);
    if (r.status === 401) {
      polling.current = false;
      setSession(null);
      setState(EMPTY);
    }
    if (r.ok && r.json.snapshot) setState(r.json.snapshot as AppState);
    return { ok: r.ok, error: r.ok ? undefined : String(r.json.error ?? "Something went wrong"), data: r.json };
  }, []);

  const register = useCallback(
    async (payload: Record<string, unknown>) => {
      const r = await post("/api/auth/register", payload);
      if (!r.ok) return String(r.json.error ?? "Registration failed");
      polling.current = true;
      setSession(r.json.session as StaffSession);
      await refresh();
      return null;
    },
    [refresh],
  );

  const login = useCallback(
    async (email: string, password: string) => {
      const r = await post("/api/auth/login", { email, password });
      if (!r.ok) return String(r.json.error ?? "Sign-in failed");
      polling.current = true;
      setSession(r.json.session as StaffSession);
      await refresh();
      return null;
    },
    [refresh],
  );

  const logout = useCallback(async () => {
    await post("/api/auth/logout", {});
    setSession(null);
    setState(EMPTY);
  }, []);

  const value = useMemo(
    () => ({ state, ready, now, session, act, login, register, refresh, logout }),
    [state, ready, now, session, act, login, register, refresh, logout],
  );
  return <StoreCtx.Provider value={value}>{children}</StoreCtx.Provider>;
}
