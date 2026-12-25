import type { GreatOlmSnapshot } from '../../core/encounters/snapshot';
import { isGreatOlmSnapshot } from '../../core/encounters/snapshot';
import { canUseAction } from '../../core/itemActions';
import { RUN_ENERGY_MAX } from '../../types/playerState';
import { PrayerType, type SimulationState } from '../../types/simulation';
import type { PrayerSphereType } from './constants';
import type { OlmGuideTarget } from './guidePlan';
import { shownOlmGuide } from './olmGuide';
import { olmScytheGuide, SCYTHES } from './scytheGuide';
import { ACCURATE, olmShadowGuide, SHADOWS } from './shadowGuide';

/** One input of the guide's auto mode, as the player would make it. */
export type OlmGuideInput =
  | { readonly type: 'protect'; readonly prayer: PrayerType }
  | { readonly type: 'boost'; readonly prayer: PrayerType }
  | { readonly type: 'special' }
  | { readonly type: 'attackStyle'; readonly index: number }
  | { readonly type: 'use'; readonly inventoryIndex: number }
  | { readonly type: 'equip'; readonly inventoryIndex: number; readonly itemId: number }
  | { readonly type: 'click'; readonly target: OlmGuideTarget };

const ELDER_MAUL = 21003;
const MAUL_SPECIAL_ENERGY = 50;
/** The Max (Shadow) loadout's gear for each hand, but for the weapon. */
const MAGIC_GEAR: readonly number[] = [21018, 21021, 21024, 21791, 12002, 31106];
const MELEE_GEAR: readonly number[] = [26382, 26384, 26386, 21295, 29801, 22981];

/** The Chambers potions of the Great Olm loadouts, every dose. */
const OVERLOAD: readonly number[] = [20993, 20994, 20995, 20996];
const PRAYER_ENHANCE: readonly number[] = [20969, 20970, 20971, 20972];
const XERICS_AID: readonly number[] = [20981, 20982, 20983, 20984];
const REVITALISATION: readonly number[] = [20957, 20958, 20959, 20960];
const STAMINA: readonly number[] = [12625, 12627, 12629, 12631];
/** An overload takes 50 hitpoints over its first ticks. */
const OVERLOAD_ABOVE_HP = 70;
const AID_AT_HP = 65;
const RESTORE_AT_PRAYER = 30;
const STAMINA_AT_ENERGY = 0.4 * RUN_ENERGY_MAX;

const SPHERE_PRAYER: Readonly<Record<PrayerSphereType, PrayerType>> = {
  magic: PrayerType.ProtectMagic,
  range: PrayerType.ProtectRange,
  melee: PrayerType.ProtectMelee,
};

/**
 * What the Olm Guide's auto mode does while this tick shows, in order: what the guide leaves to the player
 * (prayers, potions, the weapon, the Elder maul's specials), then the guide's own due click. Empty
 * whenever the guide is not guiding. `lastClick` is the last it made: the tile of a run is clicked once, as
 * the mouse is then wanted on the next target.
 */
export function olmGuideInputs(
  state: SimulationState,
  lastClick: OlmGuideTarget | null = null,
): readonly OlmGuideInput[] {
  const shadowPlan = olmShadowGuide(state);
  const plan = shadowPlan ?? olmScytheGuide(state);
  if (!plan || !isGreatOlmSnapshot(state.encounter)) return [];
  const inputs: OlmGuideInput[] = [];

  if (state.prayerState.points > 0) {
    const prayer = protectionNow(state.encounter);
    if (prayer !== state.activePrayer) inputs.push({ type: 'protect', prayer });
    const boost = shadowPlan ? PrayerType.Augury : PrayerType.Piety;
    if (!state.boostPrayers.includes(boost)) inputs.push({ type: 'boost', prayer: boost });
  }

  // Before the click, which a switch or a sip made after it would cancel.
  const inventoryIndex = potionToDrink(state);
  if (inventoryIndex !== -1) inputs.push({ type: 'use', inventoryIndex });

  const { weapon } = state.playerEquipment;
  const carried = (ids: readonly number[]) => state.inventory.findIndex((item) => item && ids.includes(item.id));
  // On the Mage Hand its energy is kept for the Melee Hand's Defence.
  const mauling =
    !shadowPlan &&
    state.specialAttack.energy >= MAUL_SPECIAL_ENERGY &&
    (weapon === ELDER_MAUL || carried([ELDER_MAUL]) !== -1);
  const wanted = shadowPlan ? SHADOWS : mauling ? [ELDER_MAUL] : SCYTHES;
  if (weapon == null || !wanted.includes(weapon)) {
    const slot = carried(wanted);
    const item = state.inventory[slot];
    if (item) inputs.push({ type: 'equip', inventoryIndex: slot, itemId: item.id });
  }
  if (weapon != null && SHADOWS.includes(weapon) && state.selectedAttackStyleIndex !== ACCURATE) {
    inputs.push({ type: 'attackStyle', index: ACCURATE });
  }
  const gear = shadowPlan ? MAGIC_GEAR : MELEE_GEAR;
  state.inventory.forEach((item, slot) => {
    if (item && gear.includes(item.id)) inputs.push({ type: 'equip', inventoryIndex: slot, itemId: item.id });
  });
  if (mauling && !state.isSpecialAttackActive) inputs.push({ type: 'special' });

  const interrupted = inputs.some(({ type }) => type === 'use' || type === 'equip');
  const due = plan.cues[0]?.ticks === 0 ? plan.cues[0].target : null;
  if (due) {
    if (!isRunningTo(due, state, lastClick)) inputs.push({ type: 'click', target: due });
  } else if (state.attackTarget !== null && interrupted) {
    // The sip or the switch called off the attack under way.
    inputs.push({ type: 'click', target: { kind: 'npc', npcId: state.attackTarget } });
  }
  return inputs;
}

function isRunningTo(target: OlmGuideTarget, state: SimulationState, lastClick: OlmGuideTarget | null): boolean {
  return (
    state.playerIsMoving &&
    target.kind === 'tile' &&
    lastClick?.kind === 'tile' &&
    target.tile[0] === lastClick.tile[0] &&
    target.tile[1] === lastClick.tile[1]
  );
}

/** What the auto mode clicks next after this tick, or null while the guide shows nothing coming. */
export function olmGuideNextTarget(state: SimulationState): OlmGuideTarget | null {
  return shownOlmGuide(state)?.cues.find(({ ticks }) => ticks > 0)?.target ?? null;
}

/** Against a sphere as it lands, else against the style he last used, which he keeps four times in five. */
function protectionNow({ state: { prayerSpheres, head } }: GreatOlmSnapshot): PrayerType {
  const landing = prayerSpheres?.find(({ ticksRemaining }) => ticksRemaining === 1);
  return SPHERE_PRAYER[landing?.sphere ?? head.lastAutoStyle];
}

/** The slot of the potion to drink now, or -1. None delays an attack. */
function potionToDrink(state: SimulationState): number {
  if (!canUseAction(state.cooldownTracks, 'potion', state.currentTick + 1)) return -1;
  const { playerHP, prayerState, runEnergy } = state;
  const slotOf = (doses: readonly number[]) => state.inventory.findIndex((item) => item && doses.includes(item.id));

  if (playerHP <= AID_AT_HP) {
    const aid = slotOf(XERICS_AID);
    if (aid !== -1) return aid;
  }
  if (state.overloadTicksRemaining === undefined && playerHP >= OVERLOAD_ABOVE_HP) {
    const overload = slotOf(OVERLOAD);
    if (overload !== -1) return overload;
  }
  if (state.prayerEnhanceTicksRemaining === undefined) {
    const enhance = slotOf(PRAYER_ENHANCE);
    if (enhance !== -1) return enhance;
  }
  if (prayerState.points <= RESTORE_AT_PRAYER) {
    const restore = slotOf(REVITALISATION);
    if (restore !== -1) return restore;
  }
  return runEnergy.energy <= STAMINA_AT_ENERGY ? slotOf(STAMINA) : -1;
}
