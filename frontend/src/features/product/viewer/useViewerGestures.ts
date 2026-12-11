import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';
import type { ViewTransform } from './useViewTransform';
import { distance, dragToFrames, IDENTITY_VIEW, midpoint, zoomAround, type Point, type View } from './viewerMath';

const ZOOM_STEP = 1.5;
const DOUBLE_TAP_MS = 300;
const DOUBLE_TAP_SLOP_PX = 30;
/** Movement below this many pixels is a tap, not a drag. */
const DRAG_SLOP_PX = 4;

type Gesture =
  | {
      kind: 'rotate';
      start: Point;
      startPosition: number;
      last: Point;
      lastTime: number;
      velocity: number;
      moved: boolean;
    }
  | { kind: 'pan'; start: Point; startView: View; moved: boolean }
  | { kind: 'pinch'; startDistance: number; startMid: Point; startView: View };

/**
 * Turns pointer, wheel and keyboard input into viewer moves. One finger or the mouse turns the
 * product (with a little inertia), two fingers pinch to zoom and pan, Ctrl or ⌘ with the wheel
 * (and trackpad pinch) zooms at the pointer, a double tap or double click zooms in and out, and
 * when zoomed one finger pans. With the keyboard: arrows turn, + and − zoom, 0 resets.
 */
export function useViewerGestures(stageRef: RefObject<HTMLDivElement | null>, count: number, transform: ViewTransform) {
  const { position, view, sizeRef, setView, zoomBy, toggleZoom, turnTo, fling, stopAnimation } = transform;
  const gesture = useRef<Gesture | null>(null);
  const pointers = useRef(new Map<number, Point>());
  const lastTap = useRef<{ time: number; point: Point } | null>(null);
  const lastPointerType = useRef('mouse');
  const [dragging, setDragging] = useState(false);
  const [interacted, setInteracted] = useState(false);

  /** Stops any inertia when the visitor acts. */
  const takeOver = useCallback(() => {
    stopAnimation();
    setInteracted(true);
  }, [stopAnimation]);

  /** A point relative to the centre of the stage. */
  const toStage = (clientX: number, clientY: number): Point => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return { x: 0, y: 0 };
    return { x: clientX - rect.left - rect.width / 2, y: clientY - rect.top - rect.height / 2 };
  };

  /** Starts a one-finger gesture: turning, or panning when zoomed in. */
  const startSingle = (point: Point) => {
    gesture.current =
      view.current.zoom > 1
        ? { kind: 'pan', start: point, startView: view.current, moved: false }
        : {
            kind: 'rotate',
            start: point,
            startPosition: position.current,
            last: point,
            lastTime: performance.now(),
            velocity: 0,
            moved: false,
          };
  };

  const startPinch = () => {
    const [a, b] = [...pointers.current.values()];
    if (!a || !b) return;
    gesture.current = {
      kind: 'pinch',
      startDistance: Math.max(1, distance(a, b)),
      startMid: midpoint(a, b),
      startView: view.current,
    };
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    lastPointerType.current = event.pointerType;
    takeOver();
    try {
      // Keeps the drag going when the pointer leaves the stage.
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Some browsers (and jsdom) refuse capture for synthetic or already-released pointers.
    }
    const point = toStage(event.clientX, event.clientY);
    pointers.current.set(event.pointerId, point);
    if (pointers.current.size === 2) startPinch();
    else if (pointers.current.size === 1) startSingle(point);
    setDragging(true);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(event.pointerId)) return;
    const point = toStage(event.clientX, event.clientY);
    pointers.current.set(event.pointerId, point);
    const current = gesture.current;
    if (!current) return;

    if (current.kind === 'pinch') {
      const [a, b] = [...pointers.current.values()];
      if (!a || !b) return;
      const mid = midpoint(a, b);
      const zoomed = zoomAround(
        current.startView,
        distance(a, b) / current.startDistance,
        current.startMid,
        sizeRef.current,
      );
      setView({ ...zoomed, x: zoomed.x + mid.x - current.startMid.x, y: zoomed.y + mid.y - current.startMid.y });
      return;
    }

    const dx = point.x - current.start.x;
    const dy = point.y - current.start.y;
    if (Math.hypot(dx, dy) > DRAG_SLOP_PX) current.moved = true;
    if (current.kind === 'pan') {
      setView({ ...current.startView, x: current.startView.x + dx, y: current.startView.y + dy });
      return;
    }

    const now = performance.now();
    const elapsed = now - current.lastTime;
    if (elapsed > 0) {
      const step = dragToFrames(point.x - current.last.x, sizeRef.current.width, count);
      // Smoothed so one jittery sample does not decide the fling.
      current.velocity = current.velocity * 0.6 + (step / elapsed) * 0.4;
    }
    current.last = point;
    current.lastTime = now;
    turnTo(current.startPosition + dragToFrames(dx, sizeRef.current.width, count));
  };

  const endPointer = (event: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) => {
    if (!pointers.current.has(event.pointerId)) return;
    const point = pointers.current.get(event.pointerId)!;
    pointers.current.delete(event.pointerId);
    const finished = gesture.current;

    if (pointers.current.size === 1) {
      // One finger of a pinch lifted: carry on with the other one.
      startSingle([...pointers.current.values()][0]!);
      return;
    }
    if (pointers.current.size > 1) return;
    gesture.current = null;
    setDragging(false);
    if (cancelled || !finished) return;

    if (finished.kind === 'rotate' && finished.moved) {
      // A finger that rested before lifting should not fling.
      const idle = performance.now() - finished.lastTime;
      fling(idle > 80 ? 0 : finished.velocity);
      return;
    }
    const wasTap = finished.kind !== 'pinch' && !finished.moved;
    if (wasTap && event.pointerType !== 'mouse') {
      const now = performance.now();
      const previous = lastTap.current;
      if (previous && now - previous.time < DOUBLE_TAP_MS && distance(previous.point, point) < DOUBLE_TAP_SLOP_PX) {
        lastTap.current = null;
        toggleZoom(point);
      } else {
        lastTap.current = { time: now, point };
      }
    }
  };

  // Ctrl/⌘ + wheel zooms at the pointer; trackpad pinches arrive the same way. A plain wheel
  // still scrolls the page. React's wheel handler is passive, so this one is added by hand.
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      takeOver();
      const rect = stage.getBoundingClientRect();
      const focus = { x: event.clientX - rect.left - rect.width / 2, y: event.clientY - rect.top - rect.height / 2 };
      zoomBy(Math.exp(-event.deltaY * 0.01), focus);
    };
    stage.addEventListener('wheel', onWheel, { passive: false });
    return () => stage.removeEventListener('wheel', onWheel);
  }, [stageRef, takeOver, zoomBy]);

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const whole = Math.round(position.current);
    const actions: Record<string, () => void> = {
      ArrowRight: () => turnTo(whole + 1),
      ArrowUp: () => turnTo(whole + 1),
      ArrowLeft: () => turnTo(whole - 1),
      ArrowDown: () => turnTo(whole - 1),
      PageUp: () => turnTo(whole + count / 4),
      PageDown: () => turnTo(whole - count / 4),
      Home: () => turnTo(0),
      End: () => turnTo(count - 1),
      '+': () => zoomBy(ZOOM_STEP),
      '=': () => zoomBy(ZOOM_STEP),
      '-': () => zoomBy(1 / ZOOM_STEP),
      '0': () => setView(IDENTITY_VIEW),
    };
    if (event.key === 'Escape' && view.current.zoom > 1) actions.Escape = () => setView(IDENTITY_VIEW);
    const action = actions[event.key];
    if (!action) return;
    event.preventDefault();
    takeOver();
    action();
  };

  const handlers = {
    onPointerDown,
    onPointerMove,
    onPointerUp: (event: ReactPointerEvent<HTMLDivElement>) => endPointer(event, false),
    onPointerCancel: (event: ReactPointerEvent<HTMLDivElement>) => endPointer(event, true),
    // Touch double taps are handled in endPointer; some browsers also send a dblclick for them.
    onDoubleClick: (event: ReactMouseEvent<HTMLDivElement>) => {
      if (lastPointerType.current === 'mouse') toggleZoom(toStage(event.clientX, event.clientY));
    },
    onKeyDown,
  };
  return { handlers, dragging, interacted };
}
