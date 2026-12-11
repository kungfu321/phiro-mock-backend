import { vi } from 'vitest';

/** The src of every image the viewer drew, in order. Cleared after each test. */
export const drawnImages: string[] = [];

export function installFakeCanvas() {
  HTMLCanvasElement.prototype.getContext = function getContext() {
    return {
      setTransform: vi.fn(),
      clearRect: vi.fn(),
      translate: vi.fn(),
      scale: vi.fn(),
      drawImage: (image: HTMLImageElement) => drawnImages.push(image.src),
    } as unknown as CanvasRenderingContext2D;
  } as unknown as typeof HTMLCanvasElement.prototype.getContext;
}
