import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { drawnImages } from '../../test/canvas';
import { frames } from '../../test/server';
import { loadImage } from './viewer/loadImage';
import { Viewer360 } from './Viewer360';

vi.mock('./viewer/loadImage', () => ({
  loadImage: vi.fn(async (url: string) => Object.assign(new Image(), { src: url })),
}));
const mockedLoad = vi.mocked(loadImage);

beforeEach(() => {
  mockedLoad.mockImplementation(async (url: string) => Object.assign(new Image(), { src: url }));
  // jsdom has no layout: give every element a 360 × 360 box, so one pixel is 0.1 frame.
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    x: 0,
    y: 0,
    left: 0,
    top: 0,
    width: 360,
    height: 360,
    right: 360,
    bottom: 360,
    toJSON: () => ({}),
  } as DOMRect);
});

async function renderViewer() {
  render(<Viewer360 frames={frames} name="Oak chair" />);
  const slider = screen.getByRole('slider', { name: 'Rotate Oak chair' });
  await waitFor(() => expect(slider).toHaveAttribute('aria-busy', 'false'));
  return slider;
}

describe('Viewer360', () => {
  it('preloads all 36 frames, a coarse turn first, and draws the first one', async () => {
    await renderViewer();
    expect(mockedLoad).toHaveBeenCalledTimes(36);
    const urls = mockedLoad.mock.calls.map(([url]) => url);
    expect(urls.slice(0, 3)).toEqual([
      '/img/frames/ast_00042/0.png',
      '/img/frames/ast_00042/4.png',
      '/img/frames/ast_00042/8.png',
    ]);
    expect(new Set(urls).size).toBe(36);
    await waitFor(() => expect(drawnImages.at(-1)).toMatch(/\/0\.png$/));
  });

  it('still draws under StrictMode, which runs effect cleanups once on mount', async () => {
    render(
      <StrictMode>
        <Viewer360 frames={frames} name="Oak chair" />
      </StrictMode>,
    );
    await waitFor(() => expect(drawnImages.at(-1)).toMatch(/\/0\.png$/));
    // A later turn must paint too: a stale paint request once blocked every redraw.
    screen.getByRole('slider').focus();
    await userEvent.keyboard('{ArrowRight}');
    await waitFor(() => expect(drawnImages.at(-1)).toMatch(/\/1\.png$/));
  });

  it('turns with the keyboard like a slider', async () => {
    const slider = await renderViewer();
    slider.focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(slider).toHaveAttribute('aria-valuenow', '10');
    await userEvent.keyboard('{ArrowLeft}{ArrowLeft}');
    expect(slider).toHaveAttribute('aria-valuenow', '350');
    await userEvent.keyboard('{Home}{PageUp}');
    expect(slider).toHaveAttribute('aria-valuenow', '90');
    await waitFor(() => expect(drawnImages.at(-1)).toMatch(/\/9\.png$/));
  });

  it('turns the product when dragged and follows the finger', async () => {
    const slider = await renderViewer();
    fireEvent.pointerDown(slider, { pointerId: 1, pointerType: 'touch', clientX: 300, clientY: 100 });
    fireEvent.pointerMove(slider, { pointerId: 1, pointerType: 'touch', clientX: 200, clientY: 100 });
    // 100 px of a 360 px stage, leftwards: 10 frames back.
    expect(slider).toHaveAttribute('aria-valuenow', '260');
    fireEvent.pointerMove(slider, { pointerId: 1, pointerType: 'touch', clientX: 340, clientY: 100 });
    // 40 px right of where it started: 4 frames forward.
    expect(slider).toHaveAttribute('aria-valuenow', '40');
    fireEvent.pointerUp(slider, { pointerId: 1, pointerType: 'touch', clientX: 340, clientY: 100 });
  });

  it('zooms with the keyboard and a double click, and resets', async () => {
    const slider = await renderViewer();
    slider.focus();
    await userEvent.keyboard('+');
    expect(slider).toHaveAttribute('aria-valuetext', '0°, zoomed 1.5×');
    await userEvent.keyboard('0');
    expect(slider).toHaveAttribute('aria-valuetext', '0°');

    fireEvent.doubleClick(slider, { clientX: 180, clientY: 180 });
    expect(slider).toHaveAttribute('aria-valuetext', '0°, zoomed 2.5×');
    slider.focus();
    await userEvent.keyboard('0');
    expect(slider).toHaveAttribute('aria-valuetext', '0°');
  });

  it('zooms on a double tap, even when the browser also sends a double click', async () => {
    const slider = await renderViewer();
    for (let tap = 0; tap < 2; tap += 1) {
      fireEvent.pointerDown(slider, { pointerId: 1, pointerType: 'touch', clientX: 180, clientY: 180 });
      fireEvent.pointerUp(slider, { pointerId: 1, pointerType: 'touch', clientX: 180, clientY: 180 });
    }
    fireEvent.doubleClick(slider, { clientX: 180, clientY: 180 });
    expect(slider).toHaveAttribute('aria-valuetext', '0°, zoomed 2.5×');
  });

  it('pinch-zooms with two fingers, then pans instead of turning while zoomed', async () => {
    const slider = await renderViewer();
    fireEvent.pointerDown(slider, { pointerId: 1, pointerType: 'touch', clientX: 140, clientY: 180 });
    fireEvent.pointerDown(slider, { pointerId: 2, pointerType: 'touch', clientX: 220, clientY: 180 });
    fireEvent.pointerMove(slider, { pointerId: 2, pointerType: 'touch', clientX: 300, clientY: 180 });
    fireEvent.pointerMove(slider, { pointerId: 1, pointerType: 'touch', clientX: 60, clientY: 180 });
    // The fingers moved from 80 px to 240 px apart.
    expect(slider).toHaveAttribute('aria-valuetext', '0°, zoomed 3.0×');
    fireEvent.pointerUp(slider, { pointerId: 2, pointerType: 'touch' });
    fireEvent.pointerUp(slider, { pointerId: 1, pointerType: 'touch' });

    fireEvent.pointerDown(slider, { pointerId: 3, pointerType: 'touch', clientX: 200, clientY: 180 });
    fireEvent.pointerMove(slider, { pointerId: 3, pointerType: 'touch', clientX: 100, clientY: 180 });
    fireEvent.pointerUp(slider, { pointerId: 3, pointerType: 'touch' });
    expect(slider).toHaveAttribute('aria-valuenow', '0');
    expect(slider).toHaveStyle({ touchAction: 'none' });
  });

  it('says when no frame could be loaded and tries again', async () => {
    mockedLoad.mockRejectedValue(new Error('offline'));
    render(<Viewer360 frames={frames} name="Oak chair" />);
    expect(await screen.findByText('The 360° images could not be loaded.')).toBeInTheDocument();

    mockedLoad.mockImplementation(async (url: string) => Object.assign(new Image(), { src: url }));
    await act(() => userEvent.click(screen.getByRole('button', { name: 'Try again' })));
    await waitFor(() => expect(screen.queryByText('The 360° images could not be loaded.')).not.toBeInTheDocument());
  });
});
