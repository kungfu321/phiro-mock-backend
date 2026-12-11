import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '../test/server';
import { ApiError, errorMessage, query, requestJson } from './client';

describe('requestJson', () => {
  it('turns the backend error format into an ApiError', async () => {
    server.use(
      http.get('*/api/assets', () =>
        HttpResponse.json({ error: { code: 'invalid_cursor', message: 'Cursor is out of range.' } }, { status: 422 }),
      ),
    );
    const error = await requestJson('/api/assets').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 422, code: 'invalid_cursor', message: 'Cursor is out of range.' });
  });

  it('waits out a 429 using Retry-After and then succeeds', async () => {
    let calls = 0;
    server.use(
      http.get('*/api/assets', () => {
        calls += 1;
        if (calls === 1) {
          return HttpResponse.json(
            { error: { code: 'rate_limited', message: 'Too many requests.' } },
            { status: 429, headers: { 'Retry-After': '0' } },
          );
        }
        return HttpResponse.json({ items: [], next_cursor: null, total: 0 });
      }),
    );
    await expect(requestJson('/api/assets')).resolves.toEqual({ items: [], next_cursor: null, total: 0 });
    expect(calls).toBe(2);
  });

  it('gives up on a long Retry-After and explains it to the user', async () => {
    server.use(
      http.get('*/api/assets', () =>
        HttpResponse.json(
          { error: { code: 'rate_limited', message: 'Too many requests.' } },
          { status: 429, headers: { 'Retry-After': '45' } },
        ),
      ),
    );
    const error = await requestJson('/api/assets').catch((e: unknown) => e);
    expect(errorMessage(error)).toBe('Too many requests. Please try again in 45 seconds.');
  });
});

describe('query', () => {
  it('leaves out empty values', () => {
    expect(query({ q: '', cursor: null, limit: 48 })).toBe('?limit=48');
    expect(query({ q: 'oak table' })).toBe('?q=oak+table');
  });
});
