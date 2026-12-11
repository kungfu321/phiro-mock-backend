import { useWindowVirtualizer } from '@tanstack/react-virtual';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Asset } from '../../api/types';
import { useElementSize } from '../../lib/useElementSize';
import { gridLayout } from './gridLayout';
import { CardSkeleton, ProductCard } from './ProductCard';

interface Props {
  assets: Asset[];
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  fetchNextPage: () => void;
}

/** Used where layout cannot be measured (tests, very first render). */
const FALLBACK_SIZE = { width: 1280, height: 0 };

/** How many rows before the end we start loading the next page. */
const PREFETCH_ROWS = 3;

/**
 * Virtualized grid: only the rows near the viewport are in the DOM, so 10,000 products
 * stay smooth on a phone. Rows scroll with the window (no inner scrollbar).
 */
export function ProductGrid({ assets, hasNextPage, isFetchingNextPage, fetchNextPage }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const { width } = useElementSize(containerRef, FALLBACK_SIZE);
  const layout = gridLayout(width);
  const [scrollMargin, setScrollMargin] = useState(0);

  const dataRows = Math.ceil(assets.length / layout.columns);
  const rowCount = dataRows + (hasNextPage ? 1 : 0); // one skeleton row while more exist

  useLayoutEffect(() => {
    setScrollMargin(containerRef.current?.offsetTop ?? 0);
  }, [width]);

  const virtualizer = useWindowVirtualizer({
    count: rowCount,
    estimateSize: () => layout.rowHeight,
    overscan: 2,
    scrollMargin,
  });

  useEffect(() => {
    virtualizer.measure();
  }, [layout.rowHeight, layout.columns, virtualizer]);

  const items = virtualizer.getVirtualItems();
  const lastIndex = items.length ? items[items.length - 1].index : -1;

  useEffect(() => {
    if (hasNextPage && !isFetchingNextPage && lastIndex >= rowCount - 1 - PREFETCH_ROWS) {
      fetchNextPage();
    }
  }, [lastIndex, rowCount, hasNextPage, isFetchingNextPage, fetchNextPage]);

  return (
    <div ref={containerRef}>
      <div
        role="list"
        aria-label="Assets"
        className="relative w-full border-l border-t border-line"
        style={{ height: virtualizer.getTotalSize() }}
      >
        {items.map((row) => {
          const start = row.index * layout.columns;
          const rowAssets = assets.slice(start, start + layout.columns);
          const isSkeleton = row.index >= dataRows;
          return (
            <div
              key={row.key}
              className="absolute left-0 top-0 grid w-full"
              style={{
                transform: `translateY(${row.start - scrollMargin}px)`,
                gridTemplateColumns: `repeat(${layout.columns}, minmax(0, 1fr))`,
                height: layout.rowHeight,
              }}
            >
              {isSkeleton
                ? Array.from({ length: layout.columns }, (_, i) => (
                    <div key={i} className="border-b border-r border-line">
                      <CardSkeleton />
                    </div>
                  ))
                : rowAssets.map((asset) => (
                    <div
                      role="listitem"
                      key={asset.id}
                      aria-label={asset.name}
                      className="border-b border-r border-line"
                    >
                      <ProductCard asset={asset} />
                    </div>
                  ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}
