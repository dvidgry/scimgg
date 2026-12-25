import { isDoomSnapshot } from '../../core/encounters/snapshot';
import { canUseAction } from '../../core/itemActions';
import { getWeaponCategory } from '../../types/attackStyles';
import { PrayerType, type SimulationState } from '../../types/simulation';
import { type GuideTarget, isRunningTo } from '../guideClicks';
import { type DelveTarget, doomDelveCues } from './delveGuide';

/** One input of the guide's auto mode, as the player would make it. */
export type DelveInput =
  | { readonly type: 'protect'; readonly prayer: PrayerType }
  | { readonly type: 'boost'; readonly prayer: PrayerType }
  | { readonly type: 'use'; readonly inventoryIndex: number }
  | { readonly type: 'equip'; readonly inventoryIndex: number; readonly itemId: number }
  | { readonly type: 'click'; readonly target: DelveTarget };

const PROTECTION = {
  range: PrayerType.ProtectRange,
  magic: PrayerType.ProtectMagic,
  melee: PrayerType.ProtectMelee,
} as const;

/** The supplies of the two Doom loadouts, every dose. */
const DIVINE_RANGING: readonly number[] = [23733, 23736, 23739, 23742];
const RANGING: readonly number[] = [2444, 169, 171, 173];
const ANTIVENOM: readonly number[] = [29824, 29827, 29830, 29833];
const SUPER_RESTORE: readonly number[] = [3024, 3026, 3028, 3030];
const SARADOMIN_BREW: readonly number[] = [6685, 6687, 6689, 6691];
const ANGLERFISH: readonly number[] = [13441];

const EAT_AT_HP = 60;
const RESTORE_AT_PRAYER = 35;
/** A divine dose costs 10 hitpoints. */
const DIVINE_FROM_HP = 75;
/** Ranging potions give 13 at 99; drink again once most of it has drained. */
const BOOST_KEPT = 8;

/**
 * What the Delve 8 Guide's auto mode does while this tick shows, in order: the guide's own due click, and what the
 * guide leaves to the player: the protection prayer for the next projectile to land, the weapon the click is for and
 * its offensive prayer, food and potions. Empty whenever the guide is not guiding. `lastClick` is the last it made.
 */
export function doomDelveInputs(state: SimulationState, lastClick: GuideTarget | null = null): readonly DelveInput[] {
  const cues = doomDelveCues(state);
  if (!cues || !isDoomSnapshot(state.encounter)) return [];
  const inputs: DelveInput[] = [];
  const due = cues[0]?.ticks === 0 ? cues[0] : null;

  if (state.prayerState.points > 0) {
    // Judged as it lands. A shattering rock has switched it off by then, so it is looked at every tick.
    const orb = state.encounter.visuals.upcoming?.orbs.find(({ tick }) => tick > state.currentTick);
    if (orb && state.activePrayer !== PROTECTION[orb.style]) {
      inputs.push({ type: 'protect', prayer: PROTECTION[orb.style] });
    }
    const boost = offensivePrayer(due?.weapon ?? state.playerEquipment.weapon);
    if (boost && !state.boostPrayers.includes(boost)) inputs.push({ type: 'boost', prayer: boost });
  }

  // Before the click, which a switch or a sip made after it would cancel.
  const inventoryIndex = supplyToUse(state);
  if (inventoryIndex !== -1) inputs.push({ type: 'use', inventoryIndex });
  if (due?.weapon !== undefined && state.playerEquipment.weapon !== due.weapon) {
    const slot = state.inventory.findIndex((item) => item?.id === due.weapon);
    if (slot !== -1) inputs.push({ type: 'equip', inventoryIndex: slot, itemId: due.weapon });
  }

  if (due) {
    if (!isRunningTo(due.target, state, lastClick)) inputs.push({ type: 'click', target: due.target });
  } else if (state.attackTarget !== null && inventoryIndex !== -1) {
    // The sip called off the attack under way.
    inputs.push({ type: 'click', target: { kind: 'npc', npcId: state.attackTarget } });
  }
  return inputs;
}

function offensivePrayer(weapon: number | undefined): PrayerType | null {
  if (weapon === undefined) return null;
  const [style] = getWeaponCategory(weapon).styles;
  if (style?.attackType === 'Ranged') return PrayerType.Rigour;
  return getWeaponCategory(weapon).styles.some(({ combatStyle }) => combatStyle === 'Casting')
    ? PrayerType.Augury
    : PrayerType.Piety;
}

/** The slot to eat or drink from now, or -1. */
function supplyToUse(state: SimulationState): number {
  const { playerHP, stats, prayerState, inventory, cooldownTracks, currentTick } = state;
  const slotOf = (doses: readonly number[]) => inventory.findIndex((item) => item && doses.includes(item.id));
  const can = (track: 'food' | 'potion') => canUseAction(cooldownTracks, track, currentTick + 1);

  if (playerHP <= EAT_AT_HP) {
    const food = can('food') ? slotOf(ANGLERFISH) : -1;
    if (food !== -1) return food;
    const brew = can('potion') ? slotOf(SARADOMIN_BREW) : -1;
    if (brew !== -1) return brew;
  }
  if (!can('potion')) return -1;
  if (state.poisonVarp >= 0) {
    const antivenom = slotOf(ANTIVENOM);
    if (antivenom !== -1) return antivenom;
  }
  const { ranged } = stats;
  if (prayerState.points <= RESTORE_AT_PRAYER || ranged.current < ranged.max) {
    const restore = slotOf(SUPER_RESTORE);
    if (restore !== -1) return restore;
  }
  if (ranged.current > ranged.max + BOOST_KEPT) return -1;
  const divine = playerHP >= DIVINE_FROM_HP ? slotOf(DIVINE_RANGING) : -1;
  return divine !== -1 ? divine : slotOf(RANGING);
}
