import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { makeAsset, server } from '../../test/server';
import { renderRoute } from '../../test/render';

describe('Catalog page', () => {
  it('shows products with links to their detail page', async () => {
    renderRoute('/');
    const link = await screen.findByRole('link', { name: /Oak chair 0042/ });
    expect(link).toHaveAttribute('href', '/products/ast_00042');
    expect(screen.getByText('1 assets')).toBeInTheDocument();
    expect(link.querySelector('img')).toHaveAttribute('loading', 'lazy');
    expect(link).toHaveTextContent('Approved');
  });

  it('loads the next page with next_cursor as the user reaches the end', async () => {
    const cursors: (string | null)[] = [];
    server.use(
      http.get('*/api/assets', ({ request }) => {
        const cursor = new URL(request.url).searchParams.get('cursor');
        cursors.push(cursor);
        if (!cursor) {
          return HttpResponse.json({
            items: Array.from({ length: 6 }, (_, i) => makeAsset(i + 1)),
            next_cursor: 'CURSOR_FROM_SERVER',
            total: 8,
          });
        }
        return HttpResponse.json({ items: [makeAsset(7), makeAsset(8)], next_cursor: null, total: 8 });
      }),
    );
    renderRoute('/');
    expect(await screen.findByRole('link', { name: /Oak chair 0008/ })).toBeInTheDocument();
    expect(cursors).toEqual([null, 'CURSOR_FROM_SERVER']);
    expect(screen.getByText('You have seen all 8 assets.')).toBeInTheDocument();
  });

  it('searches by name, starting again without a cursor', async () => {
    const requests: URLSearchParams[] = [];
    server.use(
      http.get('*/api/assets', ({ request }) => {
        const params = new URL(request.url).searchParams;
        requests.push(params);
        if (params.get('q') === 'walnut') {
          return HttpResponse.json({
            items: [makeAsset(5, 'Walnut table 0005')],
            next_cursor: null,
            total: 1,
          });
        }
        return HttpResponse.json({ items: [makeAsset(1)], next_cursor: 'next', total: 10000 });
      }),
    );
    const { router } = renderRoute('/');
    await screen.findByText('10,000 assets');

    await userEvent.type(screen.getByRole('searchbox', { name: /search assets/i }), 'walnut');

    expect(await screen.findByRole('link', { name: /Walnut table 0005/ })).toBeInTheDocument();
    expect(screen.getByText('1 result for “walnut”')).toBeInTheDocument();
    const searchRequest = requests.find((p) => p.get('q') === 'walnut');
    expect(searchRequest?.get('cursor')).toBeNull();
    // Debounced: one request for the whole word, not one per letter.
    expect(requests.filter((p) => p.get('q')).length).toBe(1);
    await waitFor(() => expect(router.state.location.search).toBe('?q=walnut'));
  });

  it('shows an empty state when nothing matches', async () => {
    server.use(http.get('*/api/assets', () => HttpResponse.json({ items: [], next_cursor: null, total: 0 })));
    renderRoute('/?q=zzz');
    expect(await screen.findByRole('heading', { name: 'No assets match “zzz”' })).toBeInTheDocument();
  });

  it('explains an error and lets the user retry', async () => {
    server.use(
      http.get('*/api/assets', () =>
        HttpResponse.json({ error: { code: 'boom', message: 'Server exploded.' } }, { status: 500 }),
      ),
    );
    renderRoute('/');
    expect(await screen.findByRole('alert')).toHaveTextContent('Server exploded.');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });
});
