import { describe, expect, it } from 'vitest';
import { makeJob } from '../../test/server';
import { isRecordFinished, jobStore } from './jobStore';

describe('jobStore', () => {
  it('persists jobs to localStorage, newest first', () => {
    jobStore.add({ id: 'job_1', title: 'First', acceptedAt: '2026-01-01T00:00:00Z' });
    jobStore.add({ id: 'job_2', title: 'Second', acceptedAt: '2026-01-01T00:01:00Z' });
    expect(jobStore.getAll().map((r) => r.id)).toEqual(['job_2', 'job_1']);
    expect(JSON.parse(localStorage.getItem('phiro.jobs.v1')!)).toHaveLength(2);
  });

  it('does not move a finished job back to running on a late update', () => {
    jobStore.add({ id: 'job_1', title: 'First', acceptedAt: '2026-01-01T00:00:00Z' });
    jobStore.update(makeJob({ job_id: 'job_1', status: 'cancelled', progress: 20 }));
    jobStore.update(makeJob({ job_id: 'job_1', status: 'running', progress: 21 }));
    expect(jobStore.getAll()[0].last).toMatchObject({ status: 'cancelled', progress: 20 });
    expect(isRecordFinished(jobStore.getAll()[0])).toBe(true);
  });
});
