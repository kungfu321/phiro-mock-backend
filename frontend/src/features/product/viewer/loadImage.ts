/** Loads and decodes one image. Kept in its own module so tests can replace it. */
export function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => {
      // decode() keeps the first draw of a frame from stalling the main thread.
      if (typeof image.decode === 'function')
        image.decode().then(
          () => resolve(image),
          () => resolve(image),
        );
      else resolve(image);
    };
    image.onerror = () => reject(new Error(`Could not load ${url}`));
    image.src = url;
  });
}
