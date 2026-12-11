import { QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { createQueryClient, routes } from '../App';

/** Render the real routes at a URL, with a fresh query cache. */
export function renderRoute(url: string, state?: unknown) {
  const { pathname, search, hash } = new URL(url, 'http://localhost');
  const router = createMemoryRouter(routes, { initialEntries: [{ pathname, search, hash, state }] });
  const client = createQueryClient();
  client.setDefaultOptions({ queries: { ...client.getDefaultOptions().queries, retry: false } });
  const utils = render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { ...utils, router, client };
}
