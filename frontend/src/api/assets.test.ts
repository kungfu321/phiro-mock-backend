import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { makeAsset, server } from '../test/server';
import { fetchAsset } from './assets';

describe('fetchAsset', () => {
  it('finds one asset by searching its number, and checks the id', async () => {
    let seenQ: string | null = null;
    server.use(
      http.get('*/api/assets', ({ request }) => {
        seenQ = new URL(request.url).searchParams.get('q');
        return HttpResponse.json({ items: [makeAsset(42)], next_cursor: null, total: 1 });
      }),
    );
    await expect(fetchAsset('ast_00042')).resolves.toMatchObject({ id: 'ast_00042' });
    expect(seenQ).toBe('0042');
  });

  it('returns null for an id that is not an asset id', async () => {
    await expect(fetchAsset('chair')).resolves.toBeNull();
  });
});
