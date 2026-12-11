import { useId, useMemo, useRef } from 'react';
import type { Frame } from '../../api/types';
import { useElementSize } from '../../lib/useElementSize';
import { usePrefersReducedMotion } from '../../lib/usePrefersReducedMotion';
import { Alert, Button, cx, ProgressBar } from '../../ui';
import { useFramePreloader } from './viewer/useFramePreloader';
import { useViewerGestures } from './viewer/useViewerGestures';
import { useViewTransform } from './viewer/useViewTransform';
import { frameAngle } from './viewer/viewerMath';
import styles from './Viewer360.module.css';

interface Props {
  frames: Frame[];
  name: string;
}

/**
 * A 360° product viewer drawn on a canvas.
 *
 * Every frame is preloaded and decoded (useFramePreloader); until a frame arrives the nearest
 * loaded one is drawn, so the view can be turned straight away. Drawing and the current view
 * are in useViewTransform, input in useViewerGestures; this component lays out the stage, its
 * loading and error states, and what screen readers hear. With the keyboard it is a slider.
 */
export function Viewer360({ frames, name }: Props) {
  const urls = useMemo(() => [...frames].sort((a, b) => a.index - b.index).map((frame) => frame.url), [frames]);
  const count = urls.length;
  const { images, loaded, failed, retry } = useFramePreloader(urls);

  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const size = useElementSize(stageRef, { width: 600, height: 600 });
  const reducedMotion = usePrefersReducedMotion();
  const instructionsId = useId();

  const transform = useViewTransform({ canvasRef, images, size, count, reducedMotion });
  const { frame, zoom } = transform;
  const { handlers, dragging, interacted } = useViewerGestures(stageRef, count, transform);

  if (count === 0) return <p className="text-muted">No 360° frames for this product.</p>;

  const angle = frameAngle(frame, count);
  const ready = loaded > 0;
  const loading = loaded + failed < count;
  const allFailed = failed === count;
  const zoomed = zoom > 1.001;

  return (
    <figure className="m-0 flex flex-col gap-2.5">
      <div
        ref={stageRef}
        role="slider"
        tabIndex={0}
        aria-label={`Rotate ${name}`}
        aria-roledescription="360° viewer"
        aria-valuemin={0}
        aria-valuemax={359}
        aria-valuenow={angle}
        aria-valuetext={zoomed ? `${angle}°, zoomed ${zoom.toFixed(1)}×` : `${angle}°`}
        aria-describedby={instructionsId}
        aria-busy={loading}
        {...handlers}
        onContextMenu={(event) => event.preventDefault()}
        className={cx(
          'relative aspect-square w-full select-none overflow-hidden outline-none',
          'border border-line bg-surface',
          'focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2',
          dragging ? 'cursor-grabbing' : zoomed ? 'cursor-move' : 'cursor-grab',
        )}
        // Vertical swipes still scroll the page until the visitor zooms in.
        style={{ touchAction: zoomed ? 'none' : 'pan-y' }}
      >
        <canvas ref={canvasRef} aria-hidden="true" className="absolute inset-0 h-full w-full" />

        {!ready && !allFailed && (
          <div className="skeleton absolute inset-0 grid place-items-center text-sm text-muted">Loading 360° view…</div>
        )}

        {ready && !interacted && (
          <div
            aria-hidden="true"
            className={cx(styles.hint, 'pointer-events-none absolute inset-x-0 bottom-4 flex justify-center')}
          >
            <span className="bg-ink/75 px-3.5 py-1.5 text-xs font-medium text-white">⟷ Drag to rotate</span>
          </div>
        )}

        {ready && loading && (
          <div className="pointer-events-none absolute inset-x-4 top-4">
            <ProgressBar
              value={Math.round(((loaded + failed) / count) * 100)}
              label="Loading angles"
              valueText={`${loaded} of ${count} angles loaded`}
            />
          </div>
        )}
      </div>

      {allFailed && (
        <Alert
          tone="error"
          action={
            <Button size="sm" variant="secondary" onClick={retry}>
              Try again
            </Button>
          }
        >
          The 360° images could not be loaded.
        </Alert>
      )}

      <figcaption className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-[13px] text-muted">
        <span>
          {name} · {angle}°{failed > 0 && !allFailed && ` · ${failed} of ${count} angles could not be loaded`}
        </span>
        <span id={instructionsId}>
          Drag or swipe to rotate, or use ← →. Pinch, Ctrl + scroll or double-tap to zoom; + and − with the keyboard.
        </span>
      </figcaption>
    </figure>
  );
}
