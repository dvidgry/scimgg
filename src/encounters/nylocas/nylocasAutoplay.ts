import type { EquipmentSlot } from '../../core/actors/types';
import { NYLOCAS_STYLES, type NylocasStyle, nylocasNpcId } from '../../npcs/nylocas/constants';
import { PrayerType, type SimulationState } from '../../types/simulation';
import { type GuideTarget, isRunningTo, nextGuideTarget } from '../guideClicks';
import { NYLOCAS_WEAPONS, type WeaponKey } from './arsenal';
import type { NylocasCast } from './casts';
import { NYLOCAS_KIND } from './constants';
import type { NylocasRole } from './controls';

/** One input of the guide's auto mode, as the player would make it. */
export type NylocasGuideInput =
  | ({ readonly type: 'cast' } & NylocasCast)
  | { readonly type: 'protect'; readonly prayer: PrayerType }
  | { readonly type: 'boost'; readonly prayer: PrayerType }
  | { readonly type: 'use'; readonly inventoryIndex: number }
  | { readonly type: 'equip'; readonly inventoryIndex: number; readonly itemId: number }
  | { readonly type: 'click'; readonly target: GuideTarget };

export interface NylocasGuideCue {
  readonly target: GuideTarget;
  readonly ticks: number;
}

export const NYLOCAS_PRAYERS: Readonly<Record<NylocasStyle, PrayerType>> = {
  melee: PrayerType.Piety,
  range: PrayerType.Rigour,
  mage: PrayerType.Augury,
};
/** Before this wave the aggressive ones cost less than the prayer points, which must last the room, unless hurt. */
const PROTECT_FROM_WAVE = 28;
const PROTECT_AT_HP = 60;
const PROTECTION: Readonly<Record<NylocasStyle, PrayerType>> = {
  melee: PrayerType.ProtectMelee,
  range: PrayerType.ProtectRange,
  mage: PrayerType.ProtectMagic,
};
type Outfit = Partial<Record<EquipmentSlot, readonly number[]>>;
/** The most items in one switch, the weapon included. */
export const SWITCH_ITEMS = 3;
/** A switch is spread over this many ticks before the attack it is for, where the weapon's cooldown leaves them. */
const SWITCH_AHEAD_TICKS = 2;
/**
 * What each role swaps with the weapon, at most two slots as in Menace's melee document ("3 way switches for mage (void
 * gloves/pants)"), and what it keeps on throughout. Of the items carried, the first in a list is worn; a slot with none is
 * left as it is. The choices are the simulator's own best within that limit: docs/encounters/nylocas-trio-method.md.
 */
const KITS: Readonly<Record<NylocasRole, Readonly<Record<NylocasStyle | 'keptOn', Outfit>>>> = {
  melee: {
    keptOn: { amulet: [29801], cape: [21295] }, // Amulet of rancour, Infernal cape
    melee: { hands: [22981], legs: [30756] }, // Ferocious gloves, Oathplate legs
    // Void knight gloves and Elite void robe, or Zaryte vambraces and Masori chaps (f)
    range: { hands: [8842, 26235], legs: [13073, 27241] },
    mage: { hands: [8842, 26235], legs: [13073, 27241] },
  },
  range: {
    keptOn: {},
    melee: { hands: [22981], amulet: [29801] },
    range: { hands: [8842], amulet: [33639] }, // Void knight gloves, Necklace of rupture
    mage: { hands: [8842], amulet: [33639] },
  },
  mage: {
    keptOn: { amulet: [12002] }, // Occult necklace
    melee: { hands: [22981] },
    range: { hands: [8842] },
    // Elidinis' ward (f), which a two-handed weapon takes off, and Confliction gauntlets
    mage: { shield: [27251], hands: [31106] },
  },
};
/** The loadouts' food, the one that heals most first. */
const FOOD: readonly number[] = [13441, 4417, 4419, 4421, 4423];
/** Two of the hardest hits here, a big's and an explosion, leave the player up. */
const EAT_AT_HP = 45;

const sameTile = (a: readonly number[], b: readonly number[]) => a[0] === b[0] && a[1] === b[1];

/** The style most of the aggressive ones up attack in, or null with none: they go for the team, the rest for the pillars. */
function aggressiveStyle({ npcs }: SimulationState): NylocasStyle | null {
  const count = (style: NylocasStyle) => {
    const ids: readonly number[] = [nylocasNpcId(style, 1, true), nylocasNpcId(style, 2, true)];
    return npcs.filter((npc) => npc.alive && ids.includes(npc.npcTypeId)).length;
  };
  const [most] = NYLOCAS_STYLES.map((style) => ({ style, up: count(style) })).sort((a, b) => b.up - a.up);
  return most.up > 0 ? most.style : null;
}

/** The switch to a call's weapon and what is worn with it. */
function switchFor(state: SimulationState, role: NylocasRole, weapon: WeaponKey): NylocasGuideInput[] {
  const { itemId, style } = NYLOCAS_WEAPONS[weapon];
  // The weapon first: an off-hand put on beside a two-handed one would take it off again.
  return switchTo(state, { weapon: [itemId], ...KITS[role][style] });
}

/** The clicks that put `outfit` on, as far as it is carried and one switch goes. */
function switchTo({ inventory, playerEquipment }: SimulationState, outfit: Outfit): NylocasGuideInput[] {
  const equips = Object.entries(outfit).flatMap(([slot, choices]): NylocasGuideInput[] => {
    const worn = playerEquipment[slot as EquipmentSlot];
    const choice = choices.find((id) => id === worn || inventory.some((item) => item?.id === id));
    if (choice === undefined || choice === worn) return [];
    return [{ type: 'equip', inventoryIndex: inventory.findIndex((item) => item?.id === choice), itemId: choice }];
  });
  return equips.slice(0, SWITCH_ITEMS);
}

/**
 * What the guide asks to be clicked: the Nylocas to attack once it can be, before that the tile to wait on, then the
 * one after it. Null away from the waves.
 */
export function nylocasGuideCues({
  encounter,
  encounterOutcome,
  playerPosition,
}: SimulationState): readonly NylocasGuideCue[] | null {
  if (encounter.kind !== NYLOCAS_KIND || encounterOutcome.phase !== 'active') return null;
  const { now, marks } = encounter.state;
  const cues: NylocasGuideCue[] = [];
  if (now && now.ticks > 0 && !sameTile(now.stand, playerPosition)) {
    cues.push({ target: { kind: 'tile', tile: now.stand }, ticks: 0 });
  }
  for (const { kind, target, npcId, ticks } of marks) {
    if (target && (kind === 'now' || kind === 'next')) cues.push({ target: { kind: 'npc', npcId }, ticks });
  }
  return cues.sort((a, b) => a.ticks - b.ticks);
}

/**
 * What the Nylocas Guide's auto mode does while this tick shows, in order: what the guide leaves to the player (food,
 * the prayers), the weapon it names, with its style's armour, then its own due click.
 */
export function nylocasGuideInputs(
  state: SimulationState,
  lastClick: GuideTarget | null = null,
): readonly NylocasGuideInput[] {
  const { encounter, inventory, attackTarget } = state;
  const due = nylocasGuideCues(state)?.find(({ ticks }) => ticks === 0)?.target;
  if (encounter.kind !== NYLOCAS_KIND) return [];
  const { now } = encounter.state;
  const inputs: NylocasGuideInput[] = [];
  if (state.playerHP <= EAT_AT_HP) {
    const food = FOOD.map((id) => inventory.findIndex((item) => item?.id === id)).find((slot) => slot !== -1);
    if (food !== undefined) inputs.push({ type: 'use', inventoryIndex: food });
  }
  const threat =
    encounter.state.wave >= PROTECT_FROM_WAVE || state.playerHP <= PROTECT_AT_HP ? aggressiveStyle(state) : null;
  const hasPrayer = state.prayerState.points > 0;
  const protection = threat && PROTECTION[threat];
  // The one that is on is a switch: pressed again it goes off, which saves the prayer points between aggressive ones.
  const press = protection ?? state.activePrayer;
  if (press !== null && hasPrayer && state.activePrayer !== protection) inputs.push({ type: 'protect', prayer: press });
  // Before the click: no spell here calls an attack off.
  if (encounter.state.cast) inputs.push({ type: 'cast', ...encounter.state.cast });
  if (!now || now.ticks > SWITCH_AHEAD_TICKS) inputs.push(...switchTo(state, KITS[encounter.state.role].keptOn));
  if (!now) return inputs;
  if (due?.kind !== 'npc' && now.ticks <= SWITCH_AHEAD_TICKS) {
    // An even share each tick, so that a full switch is an item a tick. It calls off no attack: the last one is made.
    const switches = switchFor(state, encounter.state.role, now.weapon);
    inputs.push(...switches.slice(0, Math.ceil(switches.length / (now.ticks + 1))));
  }

  if (due?.kind === 'npc') {
    const prayer = NYLOCAS_PRAYERS[NYLOCAS_WEAPONS[now.weapon].style];
    if (hasPrayer && !state.boostPrayers.includes(prayer)) inputs.push({ type: 'boost', prayer });
    inputs.push(...switchFor(state, encounter.state.role, now.weapon));
    // A bite or a switch calls off the attack under way.
    if (attackTarget !== due.npcId || inputs.some(({ type }) => type === 'use' || type === 'equip')) {
      inputs.push({ type: 'click', target: due });
    }
  } else if (due) {
    if (!isRunningTo(due, state, lastClick)) inputs.push({ type: 'click', target: due });
  } else if (attackTarget !== null) {
    // On its tile and early: another attack on the last one would make this one late.
    inputs.push({ type: 'click', target: { kind: 'tile', tile: now.stand } });
  }
  return inputs;
}

/**
 * What auto mode clicks after this tick's `inputs`, for its mouse to wait on: the next item of a switch that is close, or
 * else the guide's next target.
 */
export function nextNylocasInput(
  state: SimulationState,
  inputs: readonly NylocasGuideInput[],
): NylocasGuideInput | null {
  const { encounter } = state;
  if (encounter.kind !== NYLOCAS_KIND) return null;
  const { now, next, role } = encounter.state;
  const coming = now && now.ticks > 0 ? now : next;
  if (coming && coming.ticks <= SWITCH_AHEAD_TICKS + 1) {
    const putOn = inputs.flatMap((input) => (input.type === 'equip' ? [input.itemId] : []));
    const item = switchFor(state, role, coming.weapon).find(
      (one) => one.type === 'equip' && !putOn.includes(one.itemId),
    );
    if (item) return item;
  }
  const target = nextGuideTarget(nylocasGuideCues(state));
  return target && { type: 'click', target };
}
