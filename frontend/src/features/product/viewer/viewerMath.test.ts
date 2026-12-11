import { describe, expect, it } from 'vitest';
import {
  MAX_ZOOM,
  clampPan,
  containRect,
  dragToFrames,
  frameAngle,
  frameIndex,
  nearestAvailable,
  preloadOrder,
  wrapPosition,
  zoomAround,
} from './viewerMath';

const square = { width: 400, height: 400 };

describe('viewer maths', () => {
  it('wraps positions both ways round the turn', () => {
    expect(wrapPosition(37, 36)).toBe(1);
    expect(wrapPosition(-1, 36)).toBe(35);
    expect(frameIndex(35.6, 36)).toBe(0);
    expect(frameIndex(-0.4, 36)).toBe(0);
    expect(frameIndex(-0.6, 36)).toBe(35);
  });

  it('gives each frame its angle', () => {
    expect(frameAngle(0, 36)).toBe(0);
    expect(frameAngle(9, 36)).toBe(90);
    expect(frameAngle(35, 36)).toBe(350);
    expect(frameAngle(36, 36)).toBe(0);
  });

  it('turns the product once for a drag across the whole stage, following the finger', () => {
    expect(dragToFrames(400, 400, 36)).toBe(36);
    expect(dragToFrames(-100, 400, 36)).toBe(-9);
    expect(dragToFrames(50, 0, 36)).toBe(0);
  });

  it('keeps a zoomed image covering the stage', () => {
    expect(clampPan({ zoom: 1, x: 50, y: -20 }, square)).toEqual({ zoom: 1, x: 0, y: 0 });
    expect(clampPan({ zoom: 2, x: 500, y: -500 }, square)).toEqual({ zoom: 2, x: 200, y: -200 });
    expect(clampPan({ zoom: 9, x: 0, y: 0 }, square).zoom).toBe(MAX_ZOOM);
  });

  it('zooms around the pointer so the point under it stays put', () => {
    const focus = { x: 100, y: 50 };
    const before = { zoom: 1, x: 0, y: 0 };
    const after = zoomAround(before, 2, focus, square);
    // The image point under the focus: (focus - pan) / zoom, the same before and after.
    expect((focus.x - after.x) / after.zoom).toBeCloseTo((focus.x - before.x) / before.zoom);
    expect((focus.y - after.y) / after.zoom).toBeCloseTo((focus.y - before.y) / before.zoom);
    expect(zoomAround(after, 0.1, focus, square)).toEqual({ zoom: 1, x: 0, y: 0 });
  });

  it('fits an image inside the stage without stretching it', () => {
    expect(containRect(1600, 800, square)).toEqual({ width: 400, height: 200 });
    expect(containRect(500, 1000, square)).toEqual({ width: 200, height: 400 });
  });

  it('loads a coarse full turn first, then the frames in between', () => {
    const order = preloadOrder(12, 0, 4);
    expect(order.slice(0, 3)).toEqual([0, 4, 8]);
    expect([...order].sort((a, b) => a - b)).toEqual([...Array(12).keys()]);
    expect(preloadOrder(6, 4, 3).slice(0, 2)).toEqual([4, 1]);
  });

  it('finds the nearest frame that has loaded', () => {
    const frames = [null, null, 'b', null, null, null, null, 'h'];
    expect(nearestAvailable(frames, 2)).toBe(2);
    expect(nearestAvailable(frames, 3)).toBe(2);
    expect(nearestAvailable(frames, 0)).toBe(7);
    expect(nearestAvailable([null, null], 0)).toBe(-1);
    expect(nearestAvailable([], 0)).toBe(-1);
  });
});
