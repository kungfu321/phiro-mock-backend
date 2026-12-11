import { ApiError, requestJson } from './client';
import type { Job, JobStatus } from './types';

const FINISHED: ReadonlySet<JobStatus> = new Set(['done', 'failed', 'cancelled']);

export const isFinished = (status: JobStatus) => FINISHED.has(status);

export function createJob(label?: string): Promise<{ job_id: string }> {
  return requestJson<{ job_id: string }>('/api/jobs', {
    method: 'POST',
    body: label ? { label: label.slice(0, 100) } : {},
  });
}

function getJob(jobId: string, signal?: AbortSignal): Promise<Job> {
  return requestJson<Job>(`/api/jobs/${encodeURIComponent(jobId)}`, { signal });
}

export function cancelJob(jobId: string): Promise<Job> {
  return requestJson<Job>(`/api/jobs/${encodeURIComponent(jobId)}/cancel`, { method: 'POST' });
}

interface JobWatchHandlers {
  onUpdate: (job: Job) => void;
  /** The server no longer knows the job (404: never existed, or removed after its TTL). */
  onGone: () => void;
}

/** Polling interval used when Server-Sent Events are not available. */
const POLL_INTERVAL_MS = 2500;

/**
 * Follow a job until it finishes. Uses the SSE endpoint (one event per percent) and falls
 * back to polling GET /api/jobs/{id} if EventSource is missing or the stream fails.
 * Returns a function that stops watching.
 */
export function watchJob(jobId: string, handlers: JobWatchHandlers): () => void {
  let stopped = false;
  let source: EventSource | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const controller = new AbortController();

  const stop = () => {
    stopped = true;
    source?.close();
    source = null;
    if (timer) clearTimeout(timer);
    controller.abort();
  };

  const poll = async () => {
    if (stopped) return;
    try {
      const job = await getJob(jobId, controller.signal);
      if (stopped) return;
      handlers.onUpdate(job);
      if (isFinished(job.status)) return stop();
      timer = setTimeout(poll, POLL_INTERVAL_MS);
    } catch (error) {
      if (stopped) return;
      if (error instanceof ApiError && error.status === 404) {
        handlers.onGone();
        return stop();
      }
      const wait = error instanceof ApiError && error.retryAfter ? error.retryAfter * 1000 : POLL_INTERVAL_MS * 2;
      timer = setTimeout(poll, wait);
    }
  };

  if (typeof EventSource === 'undefined') {
    void poll();
    return stop;
  }

  source = new EventSource(`/api/jobs/${encodeURIComponent(jobId)}/events`);
  source.addEventListener('status', (event) => {
    const job = JSON.parse((event as MessageEvent<string>).data) as Job;
    handlers.onUpdate(job);
    // The server closes the stream after a finished status; close first so the browser
    // does not reconnect (each reconnect would count against the rate limit).
    if (isFinished(job.status)) stop();
  });
  source.onerror = () => {
    if (stopped) return;
    // A 404, a 429 or a dropped connection: switch to polling, which tells them apart.
    source?.close();
    source = null;
    void poll();
  };
  return stop;
}
