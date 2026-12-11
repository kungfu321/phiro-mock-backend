// The app always talks to its own origin: the Vite dev server and the nginx image both
// proxy /api and /img to the backend, so paths from the API (e.g. "/img/...") load as they are.

import type { ApiErrorBody } from './types';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  /** Seconds to wait, from the Retry-After header of a 429. */
  readonly retryAfter: number | null;

  constructor(status: number, code: string, message: string, retryAfter: number | null = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

/** A message that can be shown to a customer. */
export function errorMessage(error: unknown): string {
  if (isApiError(error)) {
    if (error.status === 429) {
      return `Too many requests. Please try again in ${error.retryAfter ?? 'a few'} seconds.`;
    }
    return error.message;
  }
  if (error instanceof TypeError) return 'Cannot reach the server. Is the backend running?';
  return error instanceof Error ? error.message : 'Something went wrong.';
}

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        reject(signal.reason);
      },
      { once: true },
    );
  });

interface RequestOptions {
  method?: 'GET' | 'POST';
  body?: unknown;
  signal?: AbortSignal;
  /** How many times a 429 is retried after its Retry-After wait. */
  retries429?: number;
  /** Longest Retry-After we are willing to wait for automatically, in seconds. */
  maxRetryWaitSeconds?: number;
}

async function toApiError(response: Response): Promise<ApiError> {
  const retryHeader = response.headers.get('Retry-After');
  const retryAfter = retryHeader !== null && retryHeader !== '' ? Number(retryHeader) : null;
  let code = `http_${response.status}`;
  let message = `Request failed (${response.status}).`;
  try {
    const body = (await response.json()) as Partial<ApiErrorBody>;
    if (body.error?.message) {
      code = body.error.code ?? code;
      message = body.error.message;
    }
  } catch {
    // Not JSON: keep the generic message.
  }
  return new ApiError(response.status, code, message, Number.isFinite(retryAfter) ? retryAfter : null);
}

/**
 * fetch() + JSON + the backend's error format. A 429 is retried after its Retry-After
 * delay (short waits only), so a burst of scrolling does not show an error at once.
 */
export async function requestJson<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, signal, retries429 = 2, maxRetryWaitSeconds = 10 } = options;
  for (let attempt = 0; ; attempt += 1) {
    const response = await fetch(path, {
      method,
      signal,
      headers: {
        Accept: 'application/json',
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (response.ok) return (await response.json()) as T;

    const error = await toApiError(response);
    const wait = error.retryAfter ?? 1;
    if (error.status === 429 && attempt < retries429 && wait <= maxRetryWaitSeconds) {
      await sleep(wait * 1000, signal);
      continue;
    }
    throw error;
  }
}

/** Build a query string, leaving out empty values. */
export function query(params: Record<string, string | number | null | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== null && value !== undefined && value !== '') search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : '';
}
