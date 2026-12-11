import { useInfiniteQuery } from '@tanstack/react-query';
import { fetchAssetPage, PAGE_SIZE } from '../../api/assets';

/**
 * Cursor pagination as the API asks: the first page has no cursor, every next page sends
 * back the previous `next_cursor` unchanged with the same search, and a new search starts
 * over (it is a new query key).
 */
export function useCatalog(search: string) {
  return useInfiniteQuery({
    queryKey: ['assets', search],
    queryFn: ({ pageParam, signal }) => fetchAssetPage({ q: search, cursor: pageParam, limit: PAGE_SIZE }, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next_cursor,
  });
}
