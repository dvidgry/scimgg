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

/**
 * An orb is prayed against from two ticks before it lands, the last click but one that counts. By then a player has
 * seen it for over half a second: his standard orb, five ticks from attack to landing, is drawn 55 cycles in, and a
 * burrowed shot flies three ticks. A rock's launch shows its orbs' styles long before.
 */
const PRAY_AHEAD_TICKS = 2;

const EAT_AT_HP = 60;
const RESTORE_AT_PRAYER = 35;
/** A divine dose costs 10 hitpoints. */
const DIVINE_FROM_HP = 75;
/** Ranging potions give 13 at 99; drink again once most of it has drained. */
const BOOST_KEPT = 8;

/**
 * What the Delve 8 Guide's auto mode does while this tick shows, in order: the guide's own due click, and what the
 * guide leaves to the player: the protection prayer for the next orb once it has been seen, the weapon the click is for and
 * its offensive prayer, food and potions. Empty whenever the guide is not guiding. `lastClick` is the last it made.
 */
export function doomDelveInputs(state: SimulationState, lastClick: GuideTarget | null = null): readonly DelveInput[] {
  const cues = doomDelveCues(state);
  if (!cues || !isDoomSnapshot(state.encounter)) return [];
  const inputs: DelveInput[] = [];
  const due = cues[0]?.ticks === 0 ? cues[0] : null;

  if (state.prayerState.points > 0) {
    const prayer = protectionOn(state, state.currentTick);
    if (prayer !== null && state.activePrayer !== prayer) inputs.push({ type: 'protect', prayer });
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

/** The protection prayer the auto mode clicks on the next tick, for its mouse to wait on, or null. */
export function nextDelvePrayer(state: SimulationState): PrayerType | null {
  if (!isDoomSnapshot(state.encounter) || state.prayerState.points <= 0) return null;
  const { currentTick } = state;
  const prayer = protectionOn(state, currentTick + 1);
  const isSwitchedOff = state.encounter.visuals.upcoming?.shatters.includes(currentTick + 1);
  const active = isSwitchedOff ? null : (protectionOn(state, currentTick) ?? state.activePrayer);
  return prayer === active ? null : prayer;
}

/** The protection prayer to have clicked while `tick` shows, or null while there is no orb to pray against yet. */
function protectionOn({ encounter }: SimulationState, tick: number): PrayerType | null {
  const upcoming = isDoomSnapshot(encounter) ? encounter.visuals.upcoming : undefined;
  const orb = upcoming?.orbs.find((next) => next.tick > tick);
  if (!orb || orb.tick > tick + PRAY_AHEAD_TICKS) return null;
  // A shattering rock switches prayers off, so one clicked before it would be wasted.
  if (upcoming?.shatters.some((shatter) => shatter > tick && shatter < orb.tick)) return null;
  return PROTECTION[orb.style];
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
