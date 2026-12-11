import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadImage } from './loadImage';

type Outcome = { load: true; decode: 'ok' | 'fails' | 'missing' } | { load: false };

/** Replaces Image with one that "loads" (or fails to load) as soon as its src is set. */
function stubImage(outcome: Outcome) {
  class FakeImage {
    decoding = '';
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    decode?: () => Promise<void>;

    constructor() {
      if (outcome.load && outcome.decode !== 'missing') {
        this.decode = () => (outcome.decode === 'ok' ? Promise.resolve() : Promise.reject(new Error('undecodable')));
      }
    }

    set src(_url: string) {
      queueMicrotask(() => (outcome.load ? this.onload?.() : this.onerror?.()));
    }
  }
  vi.stubGlobal('Image', FakeImage);
}

afterEach(() => vi.unstubAllGlobals());

describe('loadImage', () => {
  it('gives back the image once it has loaded and decoded', async () => {
    stubImage({ load: true, decode: 'ok' });
    const image = await loadImage('/img/frames/ast_00042/0.png');
    expect(image.decoding).toBe('async');
  });

  it('still gives back the image when decoding fails: the browser can draw it anyway', async () => {
    stubImage({ load: true, decode: 'fails' });
    await expect(loadImage('/img/frames/ast_00042/1.png')).resolves.toBeDefined();
  });

  it('gives back the image on a browser without decode()', async () => {
    stubImage({ load: true, decode: 'missing' });
    await expect(loadImage('/img/frames/ast_00042/2.png')).resolves.toBeDefined();
  });

  it('rejects, naming the file, when the image cannot be loaded', async () => {
    stubImage({ load: false });
    await expect(loadImage('/img/frames/ast_00042/3.png')).rejects.toThrow(
      'Could not load /img/frames/ast_00042/3.png',
    );
  });
});
