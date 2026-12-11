import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';

// jsdom loads no images: the viewer gets them at once, and the test records which.
vi.mock('./viewer/loadImage', () => ({
  loadImage: vi.fn(async (url: string) => Object.assign(new Image(), { src: url })),
}));
import { makeAsset, server } from '../../test/server';
import { renderRoute } from '../../test/render';
import { jobStore } from '../jobs/jobStore';
import { loadImage } from './viewer/loadImage';

describe('Product page', () => {
  it('uses the product passed from the catalog and shows all 36 angles', async () => {
    renderRoute('/products/ast_00042', { asset: makeAsset(42, 'Linen sofa 0042') });
    expect(await screen.findByRole('heading', { name: 'Linen sofa 0042' })).toBeInTheDocument();
    expect(await screen.findByText('36 angles')).toBeInTheDocument();
  });

  it('loads the product itself when opened from a direct link', async () => {
    renderRoute('/products/ast_00042');
    expect(await screen.findByRole('heading', { name: 'Oak chair 0042' })).toBeInTheDocument();
  });

  it('gives the 360° viewer every frame, in angle order', async () => {
    renderRoute('/products/ast_00042');
    expect(await screen.findByRole('slider', { name: /Rotate/ })).toBeInTheDocument();
    await waitFor(() => expect(vi.mocked(loadImage)).toHaveBeenCalledTimes(36));
    const urls = vi.mocked(loadImage).mock.calls.map(([url]) => url);
    expect([...urls].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))[35]).toBe(
      '/img/frames/ast_00042/35.png',
    );
    expect(urls[0]).toBe('/img/frames/ast_00042/0.png');
  });

  it('disables the job button until the backend accepts the job, then links to it', async () => {
    let release!: () => void;
    const accepted = new Promise<void>((resolve) => (release = resolve));
    server.use(
      http.post('*/api/jobs', async () => {
        await accepted;
        return HttpResponse.json({ job_id: 'job_abc123' }, { status: 202 });
      }),
    );
    renderRoute('/products/ast_00042', { asset: makeAsset(42) });
    const button = await screen.findByRole('button', { name: 'Start job' });
    await userEvent.click(button);

    expect(screen.getByRole('button', { name: 'Sending request…' })).toBeDisabled();
    release();

    expect(await screen.findByText(/Accepted by the server/)).toHaveTextContent('job_abc123');
    expect(screen.getByRole('button', { name: 'Start job' })).toBeEnabled();
    expect(screen.getByRole('link', { name: 'Follow its progress' })).toHaveAttribute('href', '/jobs#job_abc123');
    expect(jobStore.getAll()[0]).toMatchObject({ id: 'job_abc123', productId: 'ast_00042' });
  });

  it('shows why a job was not accepted', async () => {
    server.use(
      http.post('*/api/jobs', async () => {
        await delay(10);
        return HttpResponse.json({ error: { code: 'validation_error', message: 'Bad body.' } }, { status: 422 });
      }),
    );
    renderRoute('/products/ast_00042', { asset: makeAsset(42) });
    await userEvent.click(await screen.findByRole('button', { name: 'Start job' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Bad body.');
  });

  it('shows a not-found page for an unknown product', async () => {
    server.use(
      http.get('*/api/products/:id/frames', () =>
        HttpResponse.json({ error: { code: 'not_found', message: 'Product x not found.' } }, { status: 404 }),
      ),
      http.get('*/api/assets', () => HttpResponse.json({ items: [], next_cursor: null, total: 0 })),
    );
    renderRoute('/products/ast_99999');
    expect(await screen.findByText(/could not find asset “ast_99999”/)).toBeInTheDocument();
  });
});
