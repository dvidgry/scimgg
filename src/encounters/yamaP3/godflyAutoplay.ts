import { obligatorMotion } from '../../core/combat/player/obligator';
import type { YamaSnapshot } from '../../core/encounters/snapshot';
import { isYamaSnapshot } from '../../core/encounters/snapshot';
import { getAttackKindForStyle } from '../../npcs/yama/timing';
import { getWeaponCategory } from '../../types/attackStyles';
import { PrayerType, type SimulationState } from '../../types/simulation';
import { type GodflyCue, type GodflyTarget, hasObligator, yamaGodflyCues } from './godflyGuide';

/** One input of the guide's auto mode, as the player would make it. */
export type GodflyInput =
  | { readonly type: 'castMarkOfDarkness' }
  | { readonly type: 'protect'; readonly prayer: PrayerType }
  | { readonly type: 'attackStyle'; readonly index: number }
  | { readonly type: 'use'; readonly inventoryIndex: number }
  | { readonly type: 'equip'; readonly inventoryIndex: number; readonly itemId: number }
  | { readonly type: 'click'; readonly target: GodflyTarget };

/**
 * The Melee loadouts' switch that kills a flare in one cast (purging staff, gauntlets, occult), and what it
 * replaces. The contract's loadout carries the staff alone, for its Inquisitor's mace.
 */
const FLARE_GEAR: readonly number[] = [29594, 31106, 12002];
const YAMA_GEAR: readonly number[] = [29589, 24417, 22981, 29804];
/** The Obligator loadout's: the one melee weapon, so another carried beside it is left alone. */
const OBLIGATOR_GEAR: readonly number[] = [34715, 22981, 29804];
/** Cast again before the plan ahead runs past the end of the last one. */
const MARK_RECAST_TICKS = 15;

/** The potions of the contract's Melee loadout, every dose. */
const SARADOMIN_BREW: readonly number[] = [6685, 6687, 6689, 6691];
const SANFEW_SERUM: readonly number[] = [10925, 10927, 10929, 10931];
/** Low, as a brew also drains the levels the player hits with. */
const BREW_AT_HP = 45;
const RESTORE_AT_PRAYER = 60;

/**
 * What the Yama Godfly Guide's auto mode does while this tick shows, in order: the guide's own due
 * click, and what the guide leaves to the player (Mark of Darkness, the protection prayer against the
 * shot in the air, the Obligator's 5-tick Thrust, the switch for flares, and potions under the contract). Empty whenever the
 * guide is not guiding.
 */
export function yamaGodflyInputs(state: SimulationState): readonly GodflyInput[] {
  const cues = yamaGodflyCues(state);
  if (!cues || !isYamaSnapshot(state.encounter)) return [];
  const inputs: GodflyInput[] = [];

  if (state.markOfDarknessTicksRemaining < MARK_RECAST_TICKS) inputs.push({ type: 'castMarkOfDarkness' });

  const prayer = protectionAgainst(state.encounter);
  if (prayer && prayer !== state.activePrayer) inputs.push({ type: 'protect', prayer });

  const { weapon } = state.playerEquipment;
  if (obligatorMotion(weapon, state.selectedAttackStyleIndex) === 'smash') {
    const { styles } = getWeaponCategory(weapon);
    const index = styles.findIndex(({ name, combatStyle }) => name === 'Thrust' && combatStyle === 'Aggressive');
    inputs.push({ type: 'attackStyle', index });
  }

  // Before the click, which a switch or a sip made after it would cancel.
  if (state.encounter.kind === 'yama_p3_glyphic') {
    const inventoryIndex = potionToDrink(state, cues);
    if (inventoryIndex !== -1) inputs.push({ type: 'use', inventoryIndex });
  }
  const npcId = cues[0]?.target.kind === 'npc' ? cues[0].target.npcId : null;
  if (npcId !== null) {
    const isBoss = state.npcs.some((npc) => npc.id === npcId && npc.role === 'boss');
    const yamaGear = hasObligator(state) ? OBLIGATOR_GEAR : YAMA_GEAR;
    const gear = isBoss ? yamaGear : FLARE_GEAR;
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

/**
 * The slot of the potion to drink now, or -1. The contract's fight is too long to win on the player's
 * own hitpoints and prayer, which also drains faster.
 */
function potionToDrink(state: SimulationState, cues: readonly GodflyCue[]): number {
  // It would call off an attack under way that no click is about to renew.
  if (state.attackTarget !== null && cues[0]?.ticks !== 0) return -1;
  const slotOf = (doses: readonly number[]) => state.inventory.findIndex((item) => item && doses.includes(item.id));

  if (state.playerHP <= BREW_AT_HP) return slotOf(SARADOMIN_BREW);
  // Two brews in a row leave too little Magic to cast on the flares.
  const { magic } = state.stats;
  if (state.prayerState.points <= RESTORE_AT_PRAYER || magic.current < magic.max) return slotOf(SANFEW_SERUM);
  return -1;
}
