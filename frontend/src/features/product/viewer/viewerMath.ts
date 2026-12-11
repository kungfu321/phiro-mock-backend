/**
 * Pure maths for the 360° viewer, kept apart from React and the canvas so it can be unit tested.
 *
 * Coordinates: a "view" is a zoom factor plus a pan offset (x, y) in CSS pixels, measured from
 * the centre of the stage to the centre of the drawn image.
 */

const MIN_ZOOM = 1;
export const MAX_ZOOM = 4;

export interface Size {
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface View {
  zoom: number;
  x: number;
  y: number;
}

export const IDENTITY_VIEW: View = { zoom: 1, x: 0, y: 0 };

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** A continuous frame position wrapped into [0, count). */
export function wrapPosition(position: number, count: number): number {
  if (count <= 0) return 0;
  return ((position % count) + count) % count;
}

/** The frame shown for a continuous position: the nearest whole frame, wrapped. */
export function frameIndex(position: number, count: number): number {
  if (count <= 0) return 0;
  return wrapPosition(Math.round(position), count);
}

/** The angle in whole degrees of a frame, for 0 ≤ angle < 360. */
export function frameAngle(index: number, count: number): number {
  if (count <= 0) return 0;
  return Math.round((wrapPosition(index, count) * 360) / count) % 360;
}

/**
 * Frames moved by a horizontal drag of `dx` pixels. Dragging across the whole stage turns the
 * product once. Dragging right moves to higher frames: in this image set the front of the
 * product then travels the same way as the finger (checked by eye in the browser).
 */
export function dragToFrames(dx: number, stageWidth: number, count: number): number {
  if (stageWidth <= 0 || count <= 0) return 0;
  return (dx / stageWidth) * count;
}

function clampZoom(zoom: number): number {
  return clamp(zoom, MIN_ZOOM, MAX_ZOOM);
}

/** Keeps the zoomed image covering the stage: no empty band can be panned into view. */
export function clampPan(view: View, size: Size): View {
  const zoom = clampZoom(view.zoom);
  const maxX = ((zoom - 1) * size.width) / 2;
  const maxY = ((zoom - 1) * size.height) / 2;
  return { zoom, x: clamp(view.x, -maxX, maxX) || 0, y: clamp(view.y, -maxY, maxY) || 0 };
}

/**
 * Zooms by `factor` while the image point under `focus` stays under it, the way pinch and
 * Ctrl+wheel zoom feel natural. `focus` is relative to the stage centre.
 */
export function zoomAround(view: View, factor: number, focus: Point, size: Size): View {
  const zoom = clampZoom(view.zoom * factor);
  const ratio = zoom / view.zoom;
  return clampPan({ zoom, x: focus.x - (focus.x - view.x) * ratio, y: focus.y - (focus.y - view.y) * ratio }, size);
}

/** The largest rectangle with the image's proportions that fits the box, centred in it. */
export function containRect(imageWidth: number, imageHeight: number, box: Size): Size {
  if (imageWidth <= 0 || imageHeight <= 0) return { ...box };
  const scale = Math.min(box.width / imageWidth, box.height / imageHeight);
  return { width: imageWidth * scale, height: imageHeight * scale };
}

/**
 * Order in which to load frames: the starting frame, then every `stride`-th frame so the whole
 * turn works coarsely early on, then the rest.
 */
export function preloadOrder(count: number, start = 0, stride = 4): number[] {
  const order: number[] = [];
  const seen = new Set<number>();
  const push = (index: number) => {
    const wrapped = wrapPosition(index, count);
    if (!seen.has(wrapped)) {
      seen.add(wrapped);
      order.push(wrapped);
    }
  };
  for (let k = 0; k < count; k += Math.max(1, stride)) push(start + k);
  for (let k = 0; k < count; k += 1) push(start + k);
  return order;
}

/** The index of the nearest item that is available, searching both ways round; -1 if none is. */
export function nearestAvailable<T>(items: ReadonlyArray<T | null | undefined>, index: number): number {
  const count = items.length;
  if (count === 0) return -1;
  const start = wrapPosition(index, count);
  for (let step = 0; step <= count / 2; step += 1) {
    const ahead = wrapPosition(start + step, count);
    if (items[ahead] != null) return ahead;
    const behind = wrapPosition(start - step, count);
    if (items[behind] != null) return behind;
  }
  return -1;
}

/** Distance between two points. */
export function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function midpoint(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}
