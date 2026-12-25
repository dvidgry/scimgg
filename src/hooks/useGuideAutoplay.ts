import { type MutableRefObject, useEffect, useRef } from 'react';
import type { SimulationEngine } from '../core/SimulationEngine';
import type { GuideTarget } from '../encounters/guideClicks';
import type { NylocasGuideInput } from '../encounters/nylocas/nylocasAutoplay';
import type { GodflyInput } from '../encounters/yamaP3/godflyAutoplay';
import type { Coordinate, PrayerType, SimulationState } from '../types/simulation';

/** Every guide's inputs. */
export type GuideInput = GodflyInput | NylocasGuideInput;

interface UseGuideAutoplayParams {
  readonly enabled: boolean;
  /** The guide's inputs for a tick, given the last click made in the run. */
  readonly inputsFor: (state: SimulationState, lastClick: GuideTarget | null) => readonly GuideInput[];
  readonly engineRef: MutableRefObject<SimulationEngine>;
  /** A Restart keeps the engine and may land on the tick last played. */
  readonly runAttempt: number;
  readonly simulationState: SimulationState;
  readonly onTileClick: (tile: Coordinate, ctrlKey?: boolean, npcId?: string | null, action?: 'Attack') => void;
  readonly onEquipFromInventory: (inventoryIndex: number) => void;
  readonly onUseItem: (inventoryIndex: number) => void;
  readonly onAttackStyleChange: (index: number) => void;
  readonly onSpecialAttackToggle: () => void;
  readonly onPrayerChange: (prayer: PrayerType) => void;
  readonly onBoostPrayerChange: (prayer: PrayerType) => void;
  readonly onMarkOfDarknessCast: () => void;
  readonly onCast: (spell: string, choice?: string) => void;
  /** Once a tick's inputs are sent, none included, to show them. */
  readonly onPlayed?: (inputs: readonly GuideInput[]) => void;
}

/**
 * A guide plugin's auto mode: plays each tick once, as it shows, through the handlers the
 * player's own clicks use, so they meet the same input lag, recording and rules.
 */
export function useGuideAutoplay(params: UseGuideAutoplayParams): void {
  const { enabled, engineRef, runAttempt, simulationState } = params;
  const paramsRef = useRef(params);
  paramsRef.current = params;
  const playedRef = useRef<{ engine: SimulationEngine; runAttempt: number; tick: number } | null>(null);
  const lastClickRef = useRef<GuideTarget | null>(null);

  useEffect(() => {
    if (!enabled || simulationState.introActive) return;
    const engine = engineRef.current;
    const tick = simulationState.currentTick;
    // A state left over from the run before, still on screen.
    if (engine.currentTick !== tick) return;
    const played = playedRef.current;
    const isSameRun = played?.engine === engine && played.runAttempt === runAttempt;
    if (isSameRun && played.tick === tick) return;
    if (!isSameRun) lastClickRef.current = null;
    playedRef.current = { engine, runAttempt, tick };

    const {
      inputsFor,
      onTileClick,
      onEquipFromInventory,
      onUseItem,
      onAttackStyleChange,
      onSpecialAttackToggle,
      onPrayerChange,
      onBoostPrayerChange,
      onMarkOfDarknessCast,
      onCast,
      onPlayed,
    } = paramsRef.current;
    const inputs = inputsFor(simulationState, lastClickRef.current);
    for (const input of inputs) {
      if (input.type === 'click') lastClickRef.current = input.target;
      if (input.type === 'castMarkOfDarkness') onMarkOfDarknessCast();
      else if (input.type === 'cast') onCast(input.spell, input.choice);
      else if (input.type === 'protect') onPrayerChange(input.prayer);
      else if (input.type === 'boost') onBoostPrayerChange(input.prayer);
      else if (input.type === 'attackStyle') onAttackStyleChange(input.index);
      else if (input.type === 'special') onSpecialAttackToggle();
      else if (input.type === 'use') onUseItem(input.inventoryIndex);
      else if (input.type === 'equip') onEquipFromInventory(input.inventoryIndex);
      else if (input.target.kind === 'tile') onTileClick(input.target.tile);
      else onTileClick(simulationState.playerPosition, false, input.target.npcId, 'Attack');
    }
    onPlayed?.(inputs);
  }, [enabled, engineRef, runAttempt, simulationState]);
}
