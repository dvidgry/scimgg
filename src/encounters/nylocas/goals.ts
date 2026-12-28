import { bossSpawnTick } from './waves';

/** The boss spawn the room is played for: 2:55.2, 2:52.8, or the quickest there is. */
export type NylocasGoal = '255' | '252' | 'max';
export const NYLOCAS_GOALS: readonly NylocasGoal[] = ['255', '252', 'max'];
export const DEFAULT_NYLOCAS_GOAL: NylocasGoal = '255';

/** By the last tick for the room to be clear, the slowest goal last. */
const CLEAR_TICKS: Readonly<Record<NylocasGoal, number>> = { max: 268, '252': 272, '255': 276 };
/** The most stalls so far with which a goal is still worth playing for (docs/encounters/nylocas-trio-method.md). */
const MOST_STALLS = { max: 1, '252': 2 } as const;

export function goalBossTick(goal: NylocasGoal): number {
  return bossSpawnTick(CLEAR_TICKS[goal]);
}

/** The goal still on after `stalls`: a room too slow for one is played for the next, down to 2:55.2. */
export function goalStillOn(goal: NylocasGoal, stalls: number): NylocasGoal {
  if (goal === 'max' && stalls <= MOST_STALLS.max) return 'max';
  return goal !== '255' && stalls <= MOST_STALLS['252'] ? '252' : '255';
}

/** Whether one that goes on its own on `removalTick` is gone in time for `goal`. */
export function isGoneInTime(removalTick: number, goal: NylocasGoal): boolean {
  return removalTick <= CLEAR_TICKS[goal];
}
