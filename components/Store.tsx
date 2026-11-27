"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { runEscalation } from "@/lib/engine";
import { buildSeed } from "@/lib/seed";
import { SLA_MINUTES } from "@/lib/triage";
import type { AppState, Session } from "@/lib/types";

const KEY = "jeevraksha:v1";
const SESSION_KEY = "jeevraksha:session";

interface Ctx {
  state: AppState;
  ready: boolean;
  now: number;
  session: Session | null;
  /** Apply a pure state transition and persist it. */
  update: (fn: (s: AppState, now: number) => AppState) => void;
  login: (s: Session) => void;
  logout: () => void;
  resetDemo: () => void;
}

const StoreCtx = createContext<Ctx | null>(null);

export function useStore(): Ctx {
  const c = useContext(StoreCtx);
  if (!c) throw new Error("useStore outside provider");
  return c;
}

export const slaFor = (c: { priority: keyof typeof SLA_MINUTES }) => SLA_MINUTES[c.priority];

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AppState>({ cases: [], orgs: [], notifications: [], audit: [] });
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    let loaded: AppState | null = null;
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) loaded = JSON.parse(raw) as AppState;
      const sess = localStorage.getItem(SESSION_KEY);
      if (sess) setSession(JSON.parse(sess) as Session);
    } catch {
      /* corrupt or blocked storage: fall back to seed */
    }
    setState(loaded ?? buildSeed(Date.now()));
    setReady(true);
  }, []);

  const persist = useCallback((s: AppState) => {
    try {
      localStorage.setItem(KEY, JSON.stringify(s));
    } catch {
      /* quota exceeded (e.g. large photo) - keep working in memory */
    }
  }, []);

  const update = useCallback(
    (fn: (s: AppState, now: number) => AppState) => {
      const t = Date.now();
      const next = fn(stateRef.current, t);
      stateRef.current = next;
      setState(next);
      persist(next);
      setNow(t);
    },
    [persist],
  );

  // Clock tick + automatic escalation sweep.
  useEffect(() => {
    if (!ready) return;
    const sweep = () => {
      const t = Date.now();
      const next = runEscalation(stateRef.current, t, slaFor);
      setNow(t);
      if (next !== stateRef.current) {
        stateRef.current = next;
        setState(next);
        persist(next);
      }
    };
    sweep();
    const id = setInterval(sweep, 10_000);
    return () => clearInterval(id);
  }, [ready, persist]);

  const login = useCallback((s: Session) => {
    setSession(s);
    try {
      localStorage.setItem(SESSION_KEY, JSON.stringify(s));
    } catch {}
  }, []);
  const logout = useCallback(() => {
    setSession(null);
    try {
      localStorage.removeItem(SESSION_KEY);
    } catch {}
  }, []);
  const resetDemo = useCallback(() => {
    const fresh = buildSeed(Date.now());
    stateRef.current = fresh;
    setState(fresh);
    persist(fresh);
  }, [persist]);

  const value = useMemo(
    () => ({ state, ready, now, session, update, login, logout, resetDemo }),
    [state, ready, now, session, update, login, logout, resetDemo],
  );
  return <StoreCtx.Provider value={value}>{children}</StoreCtx.Provider>;
}
