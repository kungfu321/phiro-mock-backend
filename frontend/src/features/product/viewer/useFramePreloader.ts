import { useCallback, useEffect, useState } from 'react';
import { loadImage } from './loadImage';
import { preloadOrder } from './viewerMath';

interface FramePreload {
  images: (HTMLImageElement | null)[];
  loaded: number;
  failed: number;
  retry: () => void;
}

const CONCURRENCY = 6;

/**
 * Loads every frame up front, a few at a time, in an order that makes the whole turn usable
 * early. A frame that fails stays null; the viewer then shows the nearest frame it has.
 * The parent gives the viewer a new key per product, so the URLs do not change under it.
 */
export function useFramePreloader(urls: string[]): FramePreload {
  // A retry is a new run over the same URLs: a new object, so the effect runs again.
  const [run, setRun] = useState(() => ({ urls }));
  const [state, setState] = useState<Omit<FramePreload, 'retry'>>(() => ({
    images: urls.map(() => null),
    loaded: 0,
    failed: 0,
  }));

  useEffect(() => {
    const sources = run.urls;
    const status = { cancelled: false };
    const images: (HTMLImageElement | null)[] = sources.map(() => null);
    let loaded = 0;
    let failed = 0;
    const queue = preloadOrder(sources.length);
    let next = 0;

    const publish = () => {
      if (!status.cancelled) setState({ images: [...images], loaded, failed });
    };
    const worker = async () => {
      while (!status.cancelled && next < queue.length) {
        const index = queue[next++]!;
        try {
          images[index] = await loadImage(sources[index]!);
          loaded += 1;
        } catch {
          failed += 1;
        }
        publish();
      }
    };
    for (let k = 0; k < Math.min(CONCURRENCY, queue.length); k += 1) void worker();
    return () => {
      status.cancelled = true;
    };
  }, [run]);

  const retry = useCallback(() => setRun((previous) => ({ urls: previous.urls })), []);
  return { ...state, retry };
}
