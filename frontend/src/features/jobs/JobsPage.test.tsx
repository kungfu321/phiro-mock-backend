import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { makeJob, server } from '../../test/server';
import { renderRoute } from '../../test/render';
import { JobWatchers } from './JobWatchers';
import { jobStore } from './jobStore';

const record = (id: string, last = makeJob({ job_id: id })) => ({
  id,
  title: `Render pack · Chair ${id}`,
  productId: 'ast_00042',
  acceptedAt: '2026-12-11T05:00:00Z',
  last,
});

describe('Jobs page', () => {
  it('shows each status with its progress', async () => {
    jobStore.reset([
      record('job_q', makeJob({ job_id: 'job_q', status: 'queued' })),
      record('job_r', makeJob({ job_id: 'job_r', status: 'running', progress: 42 })),
      record('job_d', makeJob({ job_id: 'job_d', status: 'done', progress: 100 })),
      record('job_c', makeJob({ job_id: 'job_c', status: 'cancelled', progress: 17 })),
    ]);
    renderRoute('/jobs');
    const rows = await screen.findAllByRole('listitem');
    expect(
      rows.map((row) => within(row).getAllByText(/Queued|In progress|Completed|Cancelled/)[0].textContent),
    ).toEqual(['Queued', 'In progress', 'Completed', 'Cancelled']);
    const bars = screen.getAllByRole('progressbar');
    expect(bars.map((bar) => bar.getAttribute('aria-valuenow'))).toEqual(['0', '42', '100', '17']);
    expect(screen.getByText('1 queued · 1 in progress · 1 completed · 1 cancelled')).toBeInTheDocument();
  });

  it('cancels a running job, says the request was accepted, and keeps the job on screen', async () => {
    jobStore.reset([record('job_r', makeJob({ job_id: 'job_r', status: 'running', progress: 30 }))]);
    server.use(
      http.post('*/api/jobs/:id/cancel', ({ params }) =>
        HttpResponse.json(makeJob({ job_id: String(params.id), status: 'cancelled', progress: 31 })),
      ),
    );
    renderRoute('/jobs');
    await userEvent.click(await screen.findByRole('button', { name: 'Cancel job' }));

    expect(await screen.findByText('Cancel request accepted by the server.')).toBeInTheDocument();
    expect(screen.getByText('Cancelled')).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '31');
    expect(screen.queryByRole('button', { name: 'Cancel job' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
  });

  it('explains a cancel that came too late', async () => {
    jobStore.reset([record('job_r', makeJob({ job_id: 'job_r', status: 'running', progress: 99 }))]);
    server.use(
      http.post('*/api/jobs/:id/cancel', () =>
        HttpResponse.json(
          { error: { code: 'conflict', message: "The job 'job_r' is already done. You cannot cancel it." } },
          { status: 409 },
        ),
      ),
    );
    renderRoute('/jobs');
    await userEvent.click(await screen.findByRole('button', { name: 'Cancel job' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('already done');
  });

  it('keeps finished and cancelled jobs on the page', async () => {
    jobStore.reset([
      record('job_d', makeJob({ job_id: 'job_d', status: 'done', progress: 100 })),
      record('job_c', makeJob({ job_id: 'job_c', status: 'cancelled', progress: 40 })),
    ]);
    renderRoute('/jobs');
    expect(await screen.findByText('Completed')).toBeInTheDocument();
    expect(screen.getByText('Cancelled')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel job' })).not.toBeInTheDocument();
  });
});

describe('JobWatchers', () => {
  it('writes server updates into the store and stops at a finished status', async () => {
    jobStore.reset([record('job_x', null as never)]);
    server.use(
      http.get('*/api/jobs/:id', ({ params }) =>
        HttpResponse.json(makeJob({ job_id: String(params.id), status: 'done', progress: 100 })),
      ),
    );
    render(<JobWatchers />);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(jobStore.getAll()[0].last).toMatchObject({ status: 'done', progress: 100 });
  });

  it('keeps the last known state when the server has forgotten the job', async () => {
    jobStore.reset([record('job_old', makeJob({ job_id: 'job_old', status: 'running', progress: 64 }))]);
    server.use(
      http.get('*/api/jobs/:id', () =>
        HttpResponse.json({ error: { code: 'not_found', message: 'gone' } }, { status: 404 }),
      ),
    );
    render(<JobWatchers />);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(jobStore.getAll()[0]).toMatchObject({ gone: true, last: { progress: 64 } });
  });
});
