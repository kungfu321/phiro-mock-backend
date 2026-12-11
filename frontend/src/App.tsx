import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { lazy, Suspense, type ReactNode } from 'react';
import { createBrowserRouter, RouterProvider, type RouteObject } from 'react-router';
import { isApiError } from './api/client';
import { Layout } from './components/Layout';
import { NotFound } from './components/NotFound';
import { CatalogPage } from './features/catalog/CatalogPage';
import { JobWatchers } from './features/jobs/JobWatchers';

// Code-split: the asset page (with the 360° viewer) and the jobs page load when first visited.
const ProductPage = lazy(() => import('./features/product/ProductPage').then((m) => ({ default: m.ProductPage })));
const JobsPage = lazy(() => import('./features/jobs/JobsPage').then((m) => ({ default: m.JobsPage })));

const page = (node: ReactNode) => (
  <Suspense
    fallback={
      <div className="py-16 text-center text-muted" role="status">
        Loading…
      </div>
    }
  >
    {node}
  </Suspense>
);

export const routes: RouteObject[] = [
  {
    element: <Layout />,
    children: [
      { index: true, element: <CatalogPage /> },
      // Same id as the API path /api/products/{asset_id}/frames.
      { path: 'products/:productId', element: page(<ProductPage />) },
      { path: 'jobs', element: page(<JobsPage />) },
      { path: '*', element: <NotFound /> },
    ],
  },
];

export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 60_000,
        refetchOnWindowFocus: false,
        // The client already waits out 429s; do not retry 4xx answers.
        retry: (count, error) => !(isApiError(error) && error.status < 500) && count < 2,
      },
    },
  });
}

const router = createBrowserRouter(routes);
const queryClient = createQueryClient();

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <JobWatchers />
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}
