import { isGreatOlmSnapshot } from '../../core/encounters/snapshot';
import type { SimulationState } from '../../types/simulation';
import { hasAny, type OlmGuidePlan } from './guidePlan';
import { olmScytheGuide, SCYTHES } from './scytheGuide';
import { olmShadowGuide, SHADOWS } from './shadowGuide';

/** The Olm Guide plugin: the shadow on the Mage Hand, then the scythe on the Melee Hand. */
export function olmGuide(state: SimulationState): OlmGuidePlan | null {
  return olmShadowGuide(state) ?? olmScytheGuide(state);
}

let shown: { readonly key: string; readonly plan: OlmGuidePlan | null } | null = null;

/**
 * {@link olmGuide} as a tick shows it, planned once: a click made while the tick shows changes the
 * attack target at once, and must not move the cue it answers before the tick acts on it.
 */
export function shownOlmGuide(state: SimulationState): OlmGuidePlan | null {
  const { currentTick, playerPosition, playerNextAttackTick, isAlive, encounter } = state;
  if (!isGreatOlmSnapshot(encounter)) return null;
  const { side, phase, element, headDirection, cycleStep, headActionTicks, leftClaw, rightClaw } = encounter.state;
  const key = JSON.stringify([
    currentTick,
    playerPosition,
    playerNextAttackTick,
    isAlive,
    state.playerEquipment.weapon,
    state.selectedAttackStyleIndex,
    hasAny(state, SCYTHES),
    hasAny(state, SHADOWS),
    [side, phase, element, headDirection, cycleStep, headActionTicks, leftClaw.state, rightClaw.state],
  ]);
  if (shown?.key !== key) shown = { key, plan: olmGuide(state) };
  return shown.plan;
}
