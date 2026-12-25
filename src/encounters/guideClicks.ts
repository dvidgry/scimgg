import type { Coordinate, SimulationState } from '../types/simulation';

/** What a guide's auto mode clicks in the scene. Every guide's own targets are of these. */
export type GuideTarget =
  | { readonly kind: 'tile'; readonly tile: Coordinate }
  | { readonly kind: 'npc'; readonly npcId: string };

interface GuideCue {
  readonly target: GuideTarget;
  readonly ticks: number;
}

/** What the auto mode clicks next after this tick, or null while the guide shows nothing coming. */
export function nextGuideTarget(cues: readonly GuideCue[] | null | undefined): GuideTarget | null {
  return cues?.find(({ ticks }) => ticks > 0)?.target ?? null;
}

/**
 * Whether the player already runs to `target` from the last click made. The tile of a run is clicked once, as the
 * mouse is then wanted on the next target.
 */
export function isRunningTo(target: GuideTarget, state: SimulationState, lastClick: GuideTarget | null): boolean {
  return (
    state.playerIsMoving &&
    target.kind === 'tile' &&
    lastClick?.kind === 'tile' &&
    target.tile[0] === lastClick.tile[0] &&
    target.tile[1] === lastClick.tile[1]
  );
}
