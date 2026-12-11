import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, vi } from 'vitest';
import { server } from './server';
import { jobStore } from '../features/jobs/jobStore';
import { drawnImages, installFakeCanvas } from './canvas';

beforeAll(() => server.listen());
afterEach(() => {
  cleanup();
  server.resetHandlers();
  jobStore.reset();
  localStorage.clear();
});
afterAll(() => server.close());

// jsdom lacks these browser APIs.
window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
Element.prototype.scrollIntoView = vi.fn();

// jsdom has no PointerEvent: a MouseEvent with the pointer fields is enough for the viewer.
if (typeof window.PointerEvent === 'undefined') {
  class PointerEventPolyfill extends MouseEvent {
    pointerId: number;
    pointerType: string;
    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init);
      this.pointerId = init.pointerId ?? 1;
      this.pointerType = init.pointerType ?? 'mouse';
    }
  }
  window.PointerEvent = PointerEventPolyfill as unknown as typeof PointerEvent;
}

// jsdom has no canvas: a recording 2D context lets tests check what the viewer draws.
installFakeCanvas();
afterEach(() => {
  drawnImages.length = 0;
});
