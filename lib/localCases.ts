/**
 * Browser-side storage for citizens: the reports they have filed (with their private keys) and reports
 * written while offline that are waiting to be sent. Everything is best-effort: storage may be blocked.
 */

export interface MyCase {
  id: string;
  key: string;
  at: number;
  species: string;
}

export interface QueuedReport {
  qid: string;
  at: number;
  payload: Record<string, unknown>;
}

const CASES = "jr:mycases";
const QUEUE = "jr:queue";
export const QUEUE_EVENT = "jr:queue-changed";

function read<T>(key: string): T[] {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(v) ? (v as T[]) : [];
  } catch {
    return [];
  }
}

function write(key: string, v: unknown[]): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(v));
    return true;
  } catch {
    return false;
  }
}

const ping = () => {
  try {
    window.dispatchEvent(new Event(QUEUE_EVENT));
  } catch {
    /* ignore */
  }
};

export const getMyCases = (): MyCase[] => read<MyCase>(CASES).sort((a, b) => b.at - a.at);
export function addMyCase(c: MyCase): void {
  write(CASES, [c, ...read<MyCase>(CASES).filter((x) => x.id !== c.id)].slice(0, 30));
  ping();
}
export const keyFor = (id: string): string | null => read<MyCase>(CASES).find((c) => c.id === id)?.key ?? null;
export function forgetMyCase(id: string): void {
  write(CASES, read<MyCase>(CASES).filter((c) => c.id !== id));
  ping();
}

export const getQueue = (): QueuedReport[] => read<QueuedReport>(QUEUE);

/** Save a report for later. Returns false if the device refused to store it (e.g. storage full). */
export function enqueueReport(payload: Record<string, unknown>): boolean {
  const q = getQueue();
  const ok = write(QUEUE, [...q, { qid: `q_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, at: Date.now(), payload }]);
  ping();
  return ok;
}

let flushing = false;

/**
 * Try to send every queued report. Network/server errors keep the item for the next attempt; a permanent
 * rejection (validation failure) drops it so one bad item can never block the rest.
 */
export async function flushQueue(): Promise<{ id: string; key: string }[]> {
  if (flushing || typeof navigator === "undefined" || !navigator.onLine) return [];
  flushing = true;
  const sent: { id: string; key: string }[] = [];
  try {
    for (const item of getQueue()) {
      try {
        const r = await fetch("/api/reports", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(item.payload) });
        if (r.status === 201) {
          const j = (await r.json()) as { id: string; key: string };
          addMyCase({ id: j.id, key: j.key, at: Date.now(), species: String(item.payload.species ?? "") });
          sent.push(j);
          write(QUEUE, getQueue().filter((x) => x.qid !== item.qid));
        } else if (r.status >= 400 && r.status < 500 && r.status !== 429 && r.status !== 408) {
          write(QUEUE, getQueue().filter((x) => x.qid !== item.qid));
        } else {
          break; // server busy / rate limited: try again later
        }
      } catch {
        break; // still offline
      }
    }
  } finally {
    flushing = false;
    ping();
  }
  return sent;
}
