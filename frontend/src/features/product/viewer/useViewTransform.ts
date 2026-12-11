import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import {
  clampPan,
  containRect,
  frameIndex,
  IDENTITY_VIEW,
  nearestAvailable,
  zoomAround,
  type Point,
  type View,
} from './viewerMath';

const DOUBLE_TAP_ZOOM = 2.5;
/** Below this speed (frames per millisecond) a released drag stops at once. */
const MIN_FLING = 0.004;

interface Options {
  canvasRef: RefObject<HTMLCanvasElement | null>;
  images: (HTMLImageElement | null)[];
  size: { width: number; height: number };
  count: number;
  reducedMotion: boolean;
}

/**
 * The viewer's position (which frame) and view (zoom and pan), and the canvas drawing.
 *
 * Both live in refs and the canvas is redrawn at most once per animation frame, so a drag
 * never re-renders React for every pointer event; only the shown frame and zoom go into state.
 */
export function useViewTransform({ canvasRef, images, size, count, reducedMotion }: Options) {
  const position = useRef(0);
  const view = useRef<View>(IDENTITY_VIEW);
  const animation = useRef<number | null>(null);
  const paintRequest = useRef<number | null>(null);
  const imagesRef = useRef(images);
  const sizeRef = useRef(size);

  const [frame, setFrame] = useState(0);
  const [zoom, setZoom] = useState(1);

  const paint = useCallback(() => {
    paintRequest.current = null;
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;
    const { width, height } = sizeRef.current;
    const ratio = window.devicePixelRatio || 1;
    const pixelWidth = Math.round(width * ratio);
    const pixelHeight = Math.round(height * ratio);
    if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
    if (canvas.height !== pixelHeight) canvas.height = pixelHeight;

    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);
    const shown = nearestAvailable(imagesRef.current, frameIndex(position.current, count));
    const image = shown >= 0 ? imagesRef.current[shown] : null;
    if (!image) return;

    const box = containRect(image.naturalWidth, image.naturalHeight, { width, height });
    const { zoom: scale, x, y } = view.current;
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';
    context.translate(width / 2 + x, height / 2 + y);
    context.scale(scale, scale);
    context.drawImage(image, -box.width / 2, -box.height / 2, box.width, box.height);
  }, [canvasRef, count]);

  const schedulePaint = useCallback(() => {
    if (paintRequest.current === null) paintRequest.current = requestAnimationFrame(paint);
  }, [paint]);

  /** Pushes the ref state to React (for labels and buttons) and redraws. */
  const commit = useCallback(() => {
    setFrame(frameIndex(position.current, count));
    setZoom(view.current.zoom);
    schedulePaint();
  }, [count, schedulePaint]);

  useLayoutEffect(() => {
    imagesRef.current = images;
    sizeRef.current = size;
    view.current = clampPan(view.current, size);
    schedulePaint();
  }, [images, size, schedulePaint]);

  const stopAnimation = useCallback(() => {
    if (animation.current !== null) cancelAnimationFrame(animation.current);
    animation.current = null;
  }, []);

  useEffect(
    () => () => {
      stopAnimation();
      if (paintRequest.current !== null) cancelAnimationFrame(paintRequest.current);
      // Reset, or StrictMode's re-run of the effects leaves a cancelled request that blocks every later paint.
      paintRequest.current = null;
    },
    [stopAnimation],
  );

  const fling = useCallback(
    (velocity: number) => {
      stopAnimation();
      if (reducedMotion || Math.abs(velocity) < MIN_FLING) return;
      let speed = velocity;
      let previous = performance.now();
      const tick = (now: number) => {
        const elapsed = now - previous;
        previous = now;
        position.current += speed * elapsed;
        speed *= Math.pow(0.94, elapsed / 16);
        commit();
        animation.current = Math.abs(speed) < MIN_FLING / 2 ? null : requestAnimationFrame(tick);
      };
      animation.current = requestAnimationFrame(tick);
    },
    [commit, reducedMotion, stopAnimation],
  );

  const setView = useCallback(
    (next: View) => {
      view.current = clampPan(next, sizeRef.current);
      commit();
    },
    [commit],
  );

  const zoomBy = useCallback(
    (factor: number, focus: Point = { x: 0, y: 0 }) =>
      setView(zoomAround(view.current, factor, focus, sizeRef.current)),
    [setView],
  );

  const toggleZoom = useCallback(
    (focus: Point) => {
      if (view.current.zoom > 1) setView(IDENTITY_VIEW);
      else zoomBy(DOUBLE_TAP_ZOOM, focus);
    },
    [setView, zoomBy],
  );

  const turnTo = useCallback(
    (next: number) => {
      position.current = next;
      commit();
    },
    [commit],
  );

  return { position, view, sizeRef, frame, zoom, setView, zoomBy, toggleZoom, turnTo, fling, stopAnimation };
}

export type ViewTransform = ReturnType<typeof useViewTransform>;
