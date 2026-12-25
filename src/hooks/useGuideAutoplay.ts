import { type MutableRefObject, useEffect, useRef } from 'react';
import type { SimulationEngine } from '../core/SimulationEngine';
import type { Coordinate, PrayerType, SimulationState } from '../types/simulation';

/** What every guide's auto mode is given: when to play, and the player's own handlers to play through. */
export interface GuideAutoplayParams {
  readonly enabled: boolean;
  readonly engineRef: MutableRefObject<SimulationEngine>;
  /** A Restart keeps the engine and may land on the tick last played. */
  readonly runAttempt: number;
  readonly simulationState: SimulationState;
  readonly onTileClick: (tile: Coordinate, ctrlKey?: boolean, npcId?: string | null, action?: 'Attack') => void;
  readonly onEquipFromInventory: (inventoryIndex: number) => void;
  readonly onUseItem: (inventoryIndex: number) => void;
  readonly onPrayerChange: (prayer: PrayerType) => void;
  readonly onBoostPrayerChange: (prayer: PrayerType) => void;
}

/** The inputs every guide's auto mode makes. */
export type GuideInput =
  | { readonly type: 'protect'; readonly prayer: PrayerType }
  | { readonly type: 'boost'; readonly prayer: PrayerType }
  | { readonly type: 'use'; readonly inventoryIndex: number }
  | { readonly type: 'equip'; readonly inventoryIndex: number }
  | {
      readonly type: 'click';
      readonly target:
        | { readonly kind: 'tile'; readonly tile: Coordinate }
        | { readonly kind: 'npc'; readonly npcId: string };
    };

/**
 * A guide's auto mode: plays each tick once, as it shows, through the handlers the player's own clicks use, so
 * they meet the same input lag, recording and rules.
 */
export function useGuideAutoplay<Params extends GuideAutoplayParams>(
  params: Params,
  play: (state: SimulationState, params: Params) => void,
): void {
  const { enabled, engineRef, runAttempt, simulationState } = params;
  const latestRef = useRef({ params, play });
  latestRef.current = { params, play };
  const playedRef = useRef<{ engine: SimulationEngine; runAttempt: number; tick: number } | null>(null);

  useEffect(() => {
    if (!enabled || simulationState.introActive) return;
    const engine = engineRef.current;
    const tick = simulationState.currentTick;
    // A state left over from the run before, still on screen.
    if (engine.currentTick !== tick) return;
    const played = playedRef.current;
    if (played?.engine === engine && played.runAttempt === runAttempt && played.tick === tick) return;
    playedRef.current = { engine, runAttempt, tick };
    latestRef.current.play(simulationState, latestRef.current.params);
  }, [enabled, engineRef, runAttempt, simulationState]);
}

/** Makes one input through the player's handlers. */
export function sendGuideInput(input: GuideInput, state: SimulationState, params: GuideAutoplayParams): void {
  if (input.type === 'protect') params.onPrayerChange(input.prayer);
  else if (input.type === 'boost') params.onBoostPrayerChange(input.prayer);
  else if (input.type === 'use') params.onUseItem(input.inventoryIndex);
  else if (input.type === 'equip') params.onEquipFromInventory(input.inventoryIndex);
  else if (input.target.kind === 'tile') params.onTileClick(input.target.tile);
  else params.onTileClick(state.playerPosition, false, input.target.npcId, 'Attack');
}
