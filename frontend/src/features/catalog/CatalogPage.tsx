import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { errorMessage } from '../../api/client';
import { useDebouncedValue } from '../../lib/useDebouncedValue';
import { Alert, Button } from '../../ui';
import { SearchBox } from './SearchBox';
import { CardSkeleton } from './ProductCard';
import { ProductGrid } from './ProductGrid';
import { useCatalog } from './useCatalog';

const numberFormat = new Intl.NumberFormat('en-US');

export function CatalogPage() {
  const [params, setParams] = useSearchParams();
  const urlQuery = params.get('q') ?? '';

  const [text, setText] = useState(urlQuery);
  const search = useDebouncedValue(text, 300).trim();

  // Back/forward to a URL with another ?q=: show it in the box. Adjusted while rendering,
  // as React recommends for state that follows a changing input.
  const [shownQuery, setShownQuery] = useState(urlQuery);
  if (urlQuery !== shownQuery) {
    setShownQuery(urlQuery);
    if (text.trim() !== urlQuery.trim()) setText(urlQuery);
  }

  // The search lives in the URL: it survives a reload and the Back button.
  const lastSearch = useRef(search);
  useEffect(() => {
    if (search === lastSearch.current) return;
    lastSearch.current = search;
    setParams(
      (current) => {
        if ((current.get('q') ?? '').trim() === search) return current;
        return search ? new URLSearchParams({ q: search }) : new URLSearchParams();
      },
      { replace: true },
    );
    window.scrollTo({ top: 0 });
  }, [search, setParams]);

  const catalog = useCatalog(search);
  const assets = catalog.data?.pages.flatMap((page) => page.items) ?? [];
  const total = catalog.data?.pages[0]?.total;
  const clearSearch = () => {
    setText('');
    setParams({}, { replace: true });
  };

  return (
    <>
      <section className="flex flex-col gap-5 pb-2 pt-2">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-accent">Library</p>
          <h1 className="mt-1 text-4xl font-medium tracking-tight sm:text-6xl">All assets</h1>
        </div>
        <SearchBox text={text} onText={setText} />
      </section>

      <p className="mb-4 mt-3 min-h-6 text-sm text-muted" aria-live="polite">
        {catalog.isPending
          ? 'Loading assets…'
          : total === undefined
            ? ''
            : search
              ? `${numberFormat.format(total)} ${total === 1 ? 'result' : 'results'} for “${search}”`
              : `${numberFormat.format(total)} assets`}
      </p>

      {catalog.isError && assets.length === 0 ? (
        <Alert
          tone="error"
          action={
            <Button size="sm" variant="secondary" onClick={() => void catalog.refetch()}>
              Try again
            </Button>
          }
        >
          We could not load the library. {errorMessage(catalog.error)}
        </Alert>
      ) : catalog.isPending ? (
        <div
          className="grid grid-cols-2 border-l border-t border-line sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6"
          aria-hidden="true"
        >
          {Array.from({ length: 12 }, (_, i) => (
            <div key={i} className="border-b border-r border-line">
              <CardSkeleton />
            </div>
          ))}
        </div>
      ) : assets.length === 0 ? (
        <div className="py-16 text-center">
          <h2 className="text-xl font-semibold">No assets match “{search}”</h2>
          <p className="mt-2 text-muted">Try another name, or clear the search to see everything.</p>
          <Button variant="secondary" className="mt-6" onClick={clearSearch}>
            Clear search
          </Button>
        </div>
      ) : (
        <>
          <ProductGrid
            assets={assets}
            hasNextPage={catalog.hasNextPage}
            isFetchingNextPage={catalog.isFetchingNextPage}
            fetchNextPage={() => void catalog.fetchNextPage()}
          />
          <div className="flex justify-center py-8">
            {catalog.isFetchNextPageError ? (
              <Alert
                tone="error"
                action={
                  <Button size="sm" variant="secondary" onClick={() => void catalog.fetchNextPage()}>
                    Retry
                  </Button>
                }
              >
                {errorMessage(catalog.error)}
              </Alert>
            ) : catalog.hasNextPage ? (
              <p role="status" className="text-sm text-muted">
                {catalog.isFetchingNextPage ? 'Loading more assets…' : ''}
              </p>
            ) : (
              <p className="text-sm text-muted">You have seen all {numberFormat.format(assets.length)} assets.</p>
            )}
          </div>
        </>
      )}
    </>
  );
}
