import { query, requestJson } from './client';
import type { Asset, AssetPage, ProductFrames } from './types';

export const PAGE_SIZE = 48;

export function fetchAssetPage(
  params: { q?: string; cursor?: string | null; limit?: number },
  signal?: AbortSignal,
): Promise<AssetPage> {
  return requestJson<AssetPage>(
    `/api/assets${query({
      q: params.q?.trim(),
      cursor: params.cursor,
      limit: params.limit ?? PAGE_SIZE,
    })}`,
    { signal },
  );
}

/**
 * The API has no "get one asset" endpoint. Every asset name ends with the asset's 4-digit
 * number (e.g. "… poster 0042" for ast_00042), so a name search for that number finds it.
 * Used when the detail page is opened directly (no data passed from the catalog).
 */
export async function fetchAsset(id: string, signal?: AbortSignal): Promise<Asset | null> {
  const match = /^ast_(\d+)$/.exec(id);
  if (!match) return null;
  const number = String(Number(match[1])).padStart(4, '0');
  const page = await fetchAssetPage({ q: number, limit: 50 }, signal);
  return page.items.find((asset) => asset.id === id) ?? null;
}

export function fetchFrames(productId: string, signal?: AbortSignal): Promise<ProductFrames> {
  return requestJson<ProductFrames>(`/api/products/${encodeURIComponent(productId)}/frames`, {
    signal,
  });
}
