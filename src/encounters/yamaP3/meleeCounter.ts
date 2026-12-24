import { isYamaSnapshot } from '../../core/encounters/snapshot';
import { type YamaMeleeCounter, yamaAttackMechanics, yamaMeleeCounter } from '../../npcs/yama/yama';
import type { SimulationState } from '../../types/simulation';

/**
 * The Yama Melee Counter plugin's count for a frame, live or recorded, from the attack pattern,
 * mechanics and tick the frame publishes and the rule Yama himself decides by. Null outside a Yama
 * fight, once he is dead, or while he has no attack turned on.
 */
export function yamaMeleeCounterFor(state: SimulationState): YamaMeleeCounter | null {
  const { encounter, currentTick, mechanicsConfig } = state;
  if (!isYamaSnapshot(encounter)) return null;
  if (!state.npcs.some((npc) => npc.role === 'boss' && npc.alive)) return null;
  return yamaMeleeCounter(currentTick, encounter.state.attackPattern, yamaAttackMechanics(mechanicsConfig ?? {}));
}
