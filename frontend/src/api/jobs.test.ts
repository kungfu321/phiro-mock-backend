import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeJob, server } from '../test/server';
import { createJob, watchJob } from './jobs';
import type { Job } from './types';

/** A stand-in for the browser's EventSource (jsdom has none): tests push events by hand. */
class FakeEventSource {
  static instances: FakeEventSource[] = [];
  onerror: (() => void) | null = null;
  closed = false;
  private listeners: Array<(event: MessageEvent<string>) => void> = [];

  constructor(readonly url: string) {
    FakeEventSource.instances.push(this);
  }

  addEventListener(_type: string, listener: (event: MessageEvent<string>) => void) {
    this.listeners.push(listener);
  }

  close() {
    this.closed = true;
  }

  emit(job: Job) {
    for (const listener of this.listeners) listener({ data: JSON.stringify(job) } as MessageEvent<string>);
  }
}

function handlers() {
  return { onUpdate: vi.fn(), onGone: vi.fn() };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('watchJob over Server-Sent Events', () => {
  beforeEach(() => {
    FakeEventSource.instances = [];
    vi.stubGlobal('EventSource', FakeEventSource);
  });

  it('passes each status event on, and closes the stream once the job is finished', () => {
    const { onUpdate, onGone } = handlers();
    watchJob('job_abc', { onUpdate, onGone });
    const [stream] = FakeEventSource.instances;
    expect(stream?.url).toBe('/api/jobs/job_abc/events');

    stream?.emit(makeJob({ status: 'running', progress: 40 }));
    expect(onUpdate).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'running', progress: 40 }));
    expect(stream?.closed).toBe(false);

    // Closing at once matters: the browser would otherwise reconnect and spend rate limit.
    stream?.emit(makeJob({ status: 'done', progress: 100 }));
    expect(onUpdate).toHaveBeenCalledTimes(2);
    expect(stream?.closed).toBe(true);
    expect(onGone).not.toHaveBeenCalled();
  });

  it('closes the stream when the caller stops watching', () => {
    const stop = watchJob('job_abc', handlers());
    stop();
    expect(FakeEventSource.instances[0]?.closed).toBe(true);
  });

  it('falls back to polling when the stream fails, and reports what the server says', async () => {
    server.use(
      http.get('*/api/jobs/:id', ({ params }) =>
        HttpResponse.json(makeJob({ job_id: String(params.id), status: 'done', progress: 100 })),
      ),
    );
    const { onUpdate, onGone } = handlers();
    watchJob('job_abc', { onUpdate, onGone });
    const [stream] = FakeEventSource.instances;

    stream?.onerror?.();

    expect(stream?.closed).toBe(true);
    await vi.waitFor(() => expect(onUpdate).toHaveBeenCalledWith(expect.objectContaining({ status: 'done' })));
    expect(onGone).not.toHaveBeenCalled();
  });

  it('ignores a stream error that arrives after watching was stopped', async () => {
    const requests = vi.fn();
    server.use(
      http.get('*/api/jobs/:id', () => {
        requests();
        return HttpResponse.json(makeJob());
      }),
    );
    const stop = watchJob('job_abc', handlers());
    stop();

    FakeEventSource.instances[0]?.onerror?.();
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(requests).not.toHaveBeenCalled();
  });
});

describe('watchJob by polling (no EventSource)', () => {
  it('keeps polling until the job is finished, then stops', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const replies: Job[] = [
      makeJob({ status: 'queued' }),
      makeJob({ status: 'running', progress: 50 }),
      makeJob({ status: 'done', progress: 100 }),
    ];
    let served = 0;
    server.use(http.get('*/api/jobs/:id', () => HttpResponse.json(replies[Math.min(served++, 2)])));
    const { onUpdate } = handlers();

    watchJob('job_abc', { onUpdate, onGone: vi.fn() });

    // The first poll is at once; each later one comes a poll interval (2.5 s) after the last.
    await vi.waitFor(() => expect(onUpdate).toHaveBeenCalledTimes(1));
    await vi.advanceTimersByTimeAsync(2500);
    await vi.waitFor(() => expect(onUpdate).toHaveBeenCalledTimes(2));
    await vi.advanceTimersByTimeAsync(2500);
    await vi.waitFor(() => expect(onUpdate).toHaveBeenCalledTimes(3));
    expect(onUpdate.mock.calls.map(([job]) => (job as Job).status)).toEqual(['queued', 'running', 'done']);

    // Finished: no further requests, however long we wait.
    await vi.advanceTimersByTimeAsync(30_000);
    expect(served).toBe(3);
  });

  it('reports a job the server no longer knows (404) and stops', async () => {
    let requests = 0;
    server.use(
      http.get('*/api/jobs/:id', () => {
        requests += 1;
        return HttpResponse.json({ error: { code: 'not_found', message: 'No such job.' } }, { status: 404 });
      }),
    );
    const { onUpdate, onGone } = handlers();

    watchJob('job_abc', { onUpdate, onGone });

    await vi.waitFor(() => expect(onGone).toHaveBeenCalledTimes(1));
    expect(onUpdate).not.toHaveBeenCalled();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(requests).toBe(1);
  });

  it('tries again after a server error instead of giving up', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    let requests = 0;
    server.use(
      http.get('*/api/jobs/:id', () => {
        requests += 1;
        return requests === 1
          ? HttpResponse.json({ error: { code: 'internal', message: 'Oops.' } }, { status: 500 })
          : HttpResponse.json(makeJob({ status: 'done', progress: 100 }));
      }),
    );
    const { onUpdate, onGone } = handlers();

    watchJob('job_abc', { onUpdate, onGone });

    await vi.waitFor(() => expect(requests).toBe(1));
    expect(onUpdate).not.toHaveBeenCalled();
    // After an error the next try is twice the poll interval away.
    await vi.advanceTimersByTimeAsync(5000);
    await vi.waitFor(() => expect(onUpdate).toHaveBeenCalledWith(expect.objectContaining({ status: 'done' })));
    expect(requests).toBe(2);
    expect(onGone).not.toHaveBeenCalled();
  });

  it('stops polling when the caller stops watching', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    let requests = 0;
    server.use(
      http.get('*/api/jobs/:id', () => {
        requests += 1;
        return HttpResponse.json(makeJob({ status: 'running', progress: 10 }));
      }),
    );
    const { onUpdate } = handlers();

    const stop = watchJob('job_abc', { onUpdate, onGone: vi.fn() });
    await vi.waitFor(() => expect(onUpdate).toHaveBeenCalledTimes(1));
    stop();
    await vi.advanceTimersByTimeAsync(30_000);

    expect(requests).toBe(1);
  });
});

describe('createJob', () => {
  it('starts a job with no body when there is no label', async () => {
    let body: unknown;
    server.use(
      http.post('*/api/jobs', async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ job_id: 'job_new' }, { status: 202 });
      }),
    );

    await expect(createJob()).resolves.toEqual({ job_id: 'job_new' });
    expect(body).toEqual({});
  });

  it('cuts a long label to the 100 characters the API accepts', async () => {
    let body: { label?: string } | undefined;
    server.use(
      http.post('*/api/jobs', async ({ request }) => {
        body = (await request.json()) as { label?: string };
        return HttpResponse.json({ job_id: 'job_new' }, { status: 202 });
      }),
    );

    await createJob('x'.repeat(150));

    expect(body?.label).toHaveLength(100);
  });
});
