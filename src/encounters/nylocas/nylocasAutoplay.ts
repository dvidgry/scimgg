import type { EquipmentSlot } from '../../core/actors/types';
import { NYLOCAS_STYLES, type NylocasStyle, nylocasNpcId } from '../../npcs/nylocas/constants';
import { PrayerType, type SimulationState } from '../../types/simulation';
import { type GuideTarget, isRunningTo } from '../guideClicks';
import { NYLOCAS_WEAPONS } from './arsenal';
import { NYLOCAS_KIND } from './constants';

/** One input of the guide's auto mode, as the player would make it. */
export type NylocasGuideInput =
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
/**
 * What to wear for each style, the best first: the loadouts carry a melee set, and void or Masori for the rest. A slot
 * with none of them carried is left as it is.
 */
const OUTFITS: Readonly<Record<NylocasStyle, Partial<Record<EquipmentSlot, readonly number[]>>>> = {
  melee: {
    head: [28254], // Sanguine torva full helm
    cape: [21295, 21285], // Infernal cape, Infernal max cape
    amulet: [29801], // Amulet of rancour
    body: [30753], // Oathplate chest
    legs: [30756], // Oathplate legs
    hands: [22981], // Ferocious gloves
  },
  range: {
    head: [11664, 28254], // Void ranger helm, Sanguine torva full helm
    cape: [28955], // Blessed Dizana's quiver
    amulet: [33639], // Necklace of rupture
    body: [13072, 27238], // Elite void top, Masori body (f)
    legs: [13073, 27241], // Elite void robe, Masori chaps (f)
    hands: [8842, 26235], // Void knight gloves, Zaryte vambraces
  },
  mage: {
    head: [11664, 28254],
    cape: [28955],
    amulet: [12002, 33639], // Occult necklace
    body: [13072, 27238],
    legs: [13073, 27241],
    hands: [31106, 8842, 26235], // Confliction gauntlets
    shield: [27251], // Elidinis' ward (f)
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
  if (!now) return inputs;

  if (due?.kind === 'npc') {
    const { itemId, style } = NYLOCAS_WEAPONS[now.weapon];
    const prayer = NYLOCAS_PRAYERS[style];
    if (hasPrayer && !state.boostPrayers.includes(prayer)) inputs.push({ type: 'boost', prayer });
    // The weapon first: an off-hand put on beside a two-handed one would take it off again.
    for (const [slot, choices] of Object.entries({ weapon: [itemId], ...OUTFITS[style] })) {
      const worn = state.playerEquipment[slot as EquipmentSlot];
      const choice = choices.find((id) => id === worn || inventory.some((item) => item?.id === id));
      if (choice === undefined || choice === worn) continue;
      const inventoryIndex = inventory.findIndex((item) => item?.id === choice);
      inputs.push({ type: 'equip', inventoryIndex, itemId: choice });
    }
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
