import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { getReplayClickDurationMs, type ReplayClickType } from '../input/replayClickFeedback';
import type { PointerTarget } from '../training/pointer';
import { CursorArrow } from './cursors/PointerCursor';
import { GhostMouseMotion, type GhostMousePlan, type GhostMouseSources, type Point } from './ghostMouseMotion';
import { ReplayClickMarker } from './ReplayClickMarker';
import './ReplayCursorLayer.css';
import './GhostMouse.css';

export interface GhostMouseProps extends GhostMouseSources {
  /** The tick on screen's plan, read every animation frame; null before the first. */
  readonly getPlan: () => GhostMousePlan | null;
}

interface ShownClick extends Point {
  readonly id: number;
  readonly type: ReplayClickType;
  readonly at: number;
}

interface Shown {
  readonly position: Point | null;
  readonly clicks: readonly ShownClick[];
  readonly now: number;
}

const NOTHING: Shown = { position: null, clicks: [], now: 0 };

/**
 * An auto mode's mouse, drawn: where it waits for its next click, and each click as it lands, in the game's
 * own marks. It only shows what the auto mode does: it dispatches no event and takes none. Portaled to the
 * body, as it moves in client space over the scene and the panels alike.
 */
export function GhostMouse(props: GhostMouseProps) {
  const propsRef = useRef(props);
  propsRef.current = props;
  const [shown, setShown] = useState<Shown>(NOTHING);

  useEffect(() => {
    const motion = new GhostMouseMotion();
    let clicks: readonly ShownClick[] = [];
    let last: Point | null = null;
    let id = 0;
    let raf = 0;
    const tick = (now: number) => {
      raf = window.requestAnimationFrame(tick);
      const plan = propsRef.current.getPlan();
      if (!plan) return;
      const { position, presses } = motion.frame(plan, now, propsRef.current);
      const hadClicks = clicks.length > 0;
      clicks = [
        ...clicks.filter(({ type, at }) => now - at < getReplayClickDurationMs(type)),
        ...presses.map(({ x, y, target }) => ({ id: id++, x, y, type: markOf(target), at: now })),
      ];
      const hasMoved = position?.x !== last?.x || position?.y !== last?.y;
      last = position;
      if (hasMoved || hadClicks || clicks.length > 0) setShown({ position, clicks, now });
    };
    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, []);

  const { position, clicks, now } = shown;
  return createPortal(
    <div className="ghost-mouse" data-testid="ghost-mouse" aria-hidden="true">
      {clicks.map(({ id, type, at, x, y }) => (
        <ReplayClickMarker
          key={id}
          click={{
            key: String(id),
            occurrence: id,
            type,
            elapsedMs: now - at,
            progress: Math.min(1, (now - at) / getReplayClickDurationMs(type)),
            x,
            y,
          }}
        />
      ))}
      {position && (
        <div
          className="ghost-mouse__arrow"
          data-testid="ghost-mouse-arrow"
          style={{ transform: `translate3d(${position.x}px, ${position.y}px, 0)` }}
        >
          <CursorArrow />
        </div>
      )}
    </div>,
    document.body,
  );
}

/** The game's X, yellow on the ground and red on a target; the interface's ring elsewhere. */
function markOf({ kind }: PointerTarget): ReplayClickType {
  if (kind === 'tile') return 'yellow';
  return kind === 'npc' ? 'red' : 'ui';
}
