import { obligatorMotion } from '../../core/combat/player/obligator';
import type { YamaSnapshot } from '../../core/encounters/snapshot';
import { isYamaSnapshot } from '../../core/encounters/snapshot';
import { canUseAction } from '../../core/itemActions';
import { getAttackKindForStyle } from '../../npcs/yama/timing';
import { getWeaponCategory } from '../../types/attackStyles';
import { isPrayerUnlocked, PrayerType, type SimulationState } from '../../types/simulation';
import { type GuideTarget, isRunningTo } from '../guideClicks';
import { type GodflyTarget, hasObligator, yamaGodflyCues } from './godflyGuide';

/** One input of the guide's auto mode, as the player would make it. */
export type GodflyInput =
  | { readonly type: 'castMarkOfDarkness' }
  | { readonly type: 'protect'; readonly prayer: PrayerType }
  | { readonly type: 'boost'; readonly prayer: PrayerType }
  | { readonly type: 'attackStyle'; readonly index: number }
  | { readonly type: 'special' }
  | { readonly type: 'use'; readonly inventoryIndex: number }
  | { readonly type: 'equip'; readonly inventoryIndex: number; readonly itemId: number }
  | { readonly type: 'click'; readonly target: GodflyTarget };

/**
 * The Melee loadouts' switch that kills a flare in one cast (purging staff, gauntlets, occult), and what it
 * replaces. The contract's loadout carries the staff alone, for its Inquisitor's mace. The defender is for after the
 * two-handed Elder maul.
 */
const FLARE_GEAR: readonly number[] = [29594, 31106, 12002];
const YAMA_GEAR: readonly number[] = [29589, 24417, 22322, 22981, 29804];
/** The Obligator loadout's: the one melee weapon, so another carried beside it is left alone. */
const OBLIGATOR_GEAR: readonly number[] = [34715, 22981, 29804];
const ELDER_MAUL = 21003;
const MAUL_SPECIAL_ENERGY = 50;
/** The second is off by tick 14 from any tile the fight starts on. By tick 250 there is energy for another. */
const MAUL_UNTIL_TICK = 20;

/** Cast again before the plan ahead runs past the end of the last one. */
const MARK_RECAST_TICKS = 15;

/** The potions of the contract's loadouts, every dose. */
const DIVINE_SUPER_COMBAT: readonly number[] = [23685, 23688, 23691, 23694];
const SUPER_COMBAT: readonly number[] = [12695, 12697, 12699, 12701];
const GUTHIX_REST: readonly number[] = [4417, 4419, 4421, 4423];
const SARADOMIN_BREW: readonly number[] = [6685, 6687, 6689, 6691];
const SANFEW_SERUM: readonly number[] = [10925, 10927, 10929, 10931];
/** Ticks between two potions. */
const POTION_DELAY = 3;
/** A brew takes the boost to 105, and three natural drains to this. */
const BOOST_AT_ATTACK = 115;
/** Low, as a brew also drains the levels the player hits with. */
const BREW_AT_HP = 55;
const REST_AT_HP = 90;
const RESTORE_AT_PRAYER = 60;

/**
 * What the Yama Godfly Guide's auto mode does while this tick shows, in order: the guide's own due
 * click, and what the guide leaves to the player (Mark of Darkness, the protection prayer against the
 * shot in the air, the Obligator's 5-tick Thrust, the switch for flares, and under the contract two Elder
 * maul specials to open, potions and the offensive prayer). Empty whenever the guide is not guiding.
 * `lastClick` is the last it made.
 */
export function yamaGodflyInputs(state: SimulationState, lastClick: GuideTarget | null = null): readonly GodflyInput[] {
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
    const offensive = isPrayerUnlocked(PrayerType.Zeal, state.mechanicsConfig) ? PrayerType.Zeal : PrayerType.Piety;
    if (state.prayerState.points > 0 && !state.boostPrayers.includes(offensive)) {
      inputs.push({ type: 'boost', prayer: offensive });
    }
    const inventoryIndex = potionToDrink(state);
    if (inventoryIndex !== -1) inputs.push({ type: 'use', inventoryIndex });
  }
  const npcId = cues[0]?.target.kind === 'npc' ? cues[0].target.npcId : null;
  if (npcId !== null) {
    const isBoss = state.npcs.some((npc) => npc.id === npcId && npc.role === 'boss');
    const yamaGear = hasObligator(state) ? OBLIGATOR_GEAR : YAMA_GEAR;
    const maulCarried = weapon === ELDER_MAUL || state.inventory.some((item) => item?.id === ELDER_MAUL);
    const mauling = isBoss && maulCarried && opensWithMaul(state);
    const gear = mauling ? [ELDER_MAUL] : isBoss ? yamaGear : FLARE_GEAR;
    state.inventory.forEach((item, inventoryIndex) => {
      if (item && gear.includes(item.id)) inputs.push({ type: 'equip', inventoryIndex, itemId: item.id });
    });
    if (mauling && !state.isSpecialAttackActive) inputs.push({ type: 'special' });
  }

  if (cues[0]?.ticks === 0) {
    if (!isRunningTo(cues[0].target, state, lastClick)) inputs.push({ type: 'click', target: cues[0].target });
  } else if (state.attackTarget !== null && inputs.at(-1)?.type === 'use') {
    // The sip called off the attack under way. After a switch it stays off: that gear is for the next target.
    inputs.push({ type: 'click', target: { kind: 'npc', npcId: state.attackTarget } });
  }
  return inputs;
}

/** The contract's fight opens on the Elder maul, for the two specials full energy pays for. */
function opensWithMaul({ encounter, currentTick, specialAttack }: SimulationState): boolean {
  return (
    encounter.kind === 'yama_p3_glyphic' && currentTick < MAUL_UNTIL_TICK && specialAttack.energy >= MAUL_SPECIAL_ENERGY
  );
}

/** Against the magic or ranged attack he has just begun: it is checked when it lands, three ticks later. */
function protectionAgainst({ state: { lastAttackKind } }: YamaSnapshot): PrayerType | null {
  if (lastAttackKind === getAttackKindForStyle('magic')) return PrayerType.ProtectMagic;
  if (lastAttackKind === getAttackKindForStyle('range')) return PrayerType.ProtectRange;
  return null;
}

/**
 * The slot of the potion to drink now, or -1. The contract's fight is too long to win on the player's
 * own hitpoints and prayer, which also drains faster. No potion delays an attack, but a brew lowers the
 * levels it is made with: it goes in just after one, leaving time for a super combat before the next.
 */
function potionToDrink(state: SimulationState): number {
  if (!canUseAction(state.cooldownTracks, 'potion', state.currentTick + 1)) return -1;
  const { playerHP, stats } = state;
  const slotOf = (doses: readonly number[]) => state.inventory.findIndex((item) => item && doses.includes(item.id));
  const firstOf = (...slots: readonly number[]) => slots.find((slot) => slot !== -1) ?? -1;

  if (stats.attack.current <= BOOST_AT_ATTACK) {
    const superCombat = slotOf(SUPER_COMBAT);
    // It costs 10 hitpoints, so one holds the levels for five minutes and super combats raise them again.
    const divine = playerHP > BREW_AT_HP ? slotOf(DIVINE_SUPER_COMBAT) : -1;
    const held = state.combatTimers.statDecayLocks.attack !== undefined;
    const boost = held ? firstOf(superCombat, divine) : firstOf(divine, superCombat);
    if (boost !== -1) return boost;
  }

  if (playerHP <= BREW_AT_HP && state.playerNextAttackTick - state.currentTick > POTION_DELAY) {
    return slotOf(SARADOMIN_BREW);
  }
  // Two brews in a row leave too little Magic to cast on the flares.
  if (state.prayerState.points <= RESTORE_AT_PRAYER || stats.magic.current < stats.magic.max) {
    return slotOf(SANFEW_SERUM);
  }
  return playerHP <= REST_AT_HP ? slotOf(GUTHIX_REST) : -1;
}
