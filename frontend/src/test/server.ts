import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { Asset, Job } from '../api/types';

export function makeAsset(n: number, name = `Oak chair ${String(n).padStart(4, '0')}`): Asset {
  return {
    id: `ast_${String(n).padStart(5, '0')}`,
    name,
    project: 'Nordic Loft',
    status: 'approved',
    created_at: '2026-03-14T08:21:00Z',
    width: 640,
    height: 640,
    url: `/img/assets/ast_${String(n).padStart(5, '0')}.png`,
  };
}

export function makeJob(overrides: Partial<Job> = {}): Job {
  return {
    job_id: 'job_test000001',
    status: 'queued',
    progress: 0,
    created_at: '2026-12-11T05:00:00Z',
    error: null,
    ...overrides,
  };
}

export const frames = Array.from({ length: 36 }, (_, index) => ({
  index,
  angle: index * 10,
  url: `/img/frames/ast_00042/${index}.png`,
  width: 720,
  height: 720,
}));

/** Default handlers: a fake API good enough for most tests; tests override what they need. */
export const server = setupServer(
  http.get('*/api/assets', () => HttpResponse.json({ items: [makeAsset(42)], next_cursor: null, total: 1 })),
  http.get('*/api/products/:id/frames', ({ params }) => HttpResponse.json({ product_id: params.id, frames })),
  http.get('*/api/jobs/:id', ({ params }) => HttpResponse.json(makeJob({ job_id: String(params.id) }))),
);
