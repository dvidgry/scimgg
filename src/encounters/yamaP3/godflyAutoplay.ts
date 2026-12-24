import type { YamaSnapshot } from '../../core/encounters/snapshot';
import { isYamaSnapshot } from '../../core/encounters/snapshot';
import { getAttackKindForStyle } from '../../npcs/yama/timing';
import { PrayerType, type SimulationState } from '../../types/simulation';
import { type GodflyTarget, yamaGodflyCues } from './godflyGuide';

/** One input of the guide's auto mode, as the player would make it. */
export type GodflyInput =
  | { readonly type: 'castMarkOfDarkness' }
  | { readonly type: 'protect'; readonly prayer: PrayerType }
  | { readonly type: 'equip'; readonly inventoryIndex: number; readonly itemId: number }
  | { readonly type: 'click'; readonly target: GodflyTarget };

/** The Melee loadout's switch that kills a flare in one cast (purging staff, gauntlets, occult), and what it replaces. */
const FLARE_GEAR: readonly number[] = [29594, 31106, 12002];
const YAMA_GEAR: readonly number[] = [29589, 22981, 29804];
/** Cast again before the plan ahead runs past the end of the last one. */
const MARK_RECAST_TICKS = 15;

/**
 * What the Yama Godfly Guide's auto mode does while this tick shows, in order: the guide's own due
 * click, and what the guide leaves to the player (Mark of Darkness, the protection prayer against the
 * shot in the air, the switch for flares). Empty whenever the guide is not guiding.
 */
export function yamaGodflyInputs(state: SimulationState): readonly GodflyInput[] {
  const cues = yamaGodflyCues(state);
  if (!cues || !isYamaSnapshot(state.encounter)) return [];
  const inputs: GodflyInput[] = [];

  if (state.markOfDarknessTicksRemaining < MARK_RECAST_TICKS) inputs.push({ type: 'castMarkOfDarkness' });

  const prayer = protectionAgainst(state.encounter);
  if (prayer && prayer !== state.activePrayer) inputs.push({ type: 'protect', prayer });

  // Before the click, which a switch made after it would cancel.
  const npcId = cues[0]?.target.kind === 'npc' ? cues[0].target.npcId : null;
  if (npcId !== null) {
    const isBoss = state.npcs.some((npc) => npc.id === npcId && npc.role === 'boss');
    const gear = isBoss ? YAMA_GEAR : FLARE_GEAR;
    state.inventory.forEach((item, inventoryIndex) => {
      if (item && gear.includes(item.id)) inputs.push({ type: 'equip', inventoryIndex, itemId: item.id });
    });
  }

  if (cues[0]?.ticks === 0) inputs.push({ type: 'click', target: cues[0].target });
  return inputs;
}

/** Against the magic or ranged attack he has just begun: it is checked when it lands, three ticks later. */
function protectionAgainst({ state: { lastAttackKind } }: YamaSnapshot): PrayerType | null {
  if (lastAttackKind === getAttackKindForStyle('magic')) return PrayerType.ProtectMagic;
  if (lastAttackKind === getAttackKindForStyle('range')) return PrayerType.ProtectRange;
  return null;
}
