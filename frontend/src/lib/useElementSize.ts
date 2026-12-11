import { useLayoutEffect, useRef, useState, type RefObject } from 'react';

interface ElementSize {
  width: number;
  height: number;
}

/** Size of an element in CSS pixels, kept up to date with ResizeObserver. */
export function useElementSize(ref: RefObject<HTMLElement | null>, fallback: ElementSize): ElementSize {
  const [size, setSize] = useState(fallback);
  // Only used where layout cannot be measured (tests, the very first render), so the first value is kept.
  const fallbackRef = useRef(fallback);

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const read = () => {
      const rect = element.getBoundingClientRect();
      const next = rect.width > 0 && rect.height > 0 ? { width: rect.width, height: rect.height } : fallbackRef.current;
      setSize((current) => (current.width === next.width && current.height === next.height ? current : next));
    };
    read();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', read);
      return () => window.removeEventListener('resize', read);
    }
    const observer = new ResizeObserver(read);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);

  return size;
}
