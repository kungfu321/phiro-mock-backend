import { useSyncExternalStore } from 'react';
import { isFinished } from '../../api/jobs';
import type { Job } from '../../api/types';

/**
 * The API has no "list jobs" endpoint, so the browser remembers the jobs it started.
 * Records live in localStorage: finished and cancelled jobs stay on screen, also after a
 * reload and after the server has forgotten them (its TTL is 10 minutes).
 */
export interface JobRecord {
  id: string;
  /** What the job was started for, shown to the customer. */
  title: string;
  productId?: string;
  /** When this browser got the 202 for the job. */
  acceptedAt: string;
  /** Latest state the server reported, or null before the first update. */
  last: Job | null;
  /** The server answered 404: the job expired there. `last` is the last known state. */
  gone?: boolean;
}

const STORAGE_KEY = 'phiro.jobs.v1';
type Listener = () => void;

function load(): JobRecord[] {
  try {
    const raw = globalThis.localStorage?.getItem(STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as JobRecord[]) : [];
  } catch {
    return [];
  }
}

let records: JobRecord[] = load();
const listeners = new Set<Listener>();

function commit(next: JobRecord[]) {
  records = next;
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(records));
  } catch {
    // Storage full or blocked: the list still works for this visit.
  }
  listeners.forEach((listener) => listener());
}

export const jobStore = {
  getAll: () => records,
  subscribe(listener: Listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  add(record: Omit<JobRecord, 'last'> & { last?: Job | null }) {
    if (records.some((r) => r.id === record.id)) return;
    commit([{ last: null, ...record }, ...records]);
  },
  update(job: Job) {
    commit(
      records.map((r) => {
        if (r.id !== job.job_id) return r;
        // A finished job never runs again: ignore a late, older snapshot.
        if (r.last && isFinished(r.last.status) && !isFinished(job.status)) return r;
        return { ...r, last: job, gone: false };
      }),
    );
  },
  markGone(id: string) {
    commit(records.map((r) => (r.id === id ? { ...r, gone: true } : r)));
  },
  /** Tests only. */
  reset(next: JobRecord[] = []) {
    commit(next);
  },
  /** Re-read storage (another tab changed it). */
  reload() {
    records = load();
    listeners.forEach((listener) => listener());
  },
};

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key === STORAGE_KEY) jobStore.reload();
  });
}

export function isRecordFinished(record: JobRecord): boolean {
  return record.gone === true || (record.last !== null && isFinished(record.last.status));
}

export function useJobs(): JobRecord[] {
  return useSyncExternalStore(jobStore.subscribe, jobStore.getAll, jobStore.getAll);
}

export function useActiveJobCount(): number {
  return useJobs().filter((r) => !isRecordFinished(r)).length;
}
