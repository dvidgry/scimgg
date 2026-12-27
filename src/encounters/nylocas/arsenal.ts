import { calculateProjectileEndTime, hitDelayFromEndTime, PROJ_ANIM_TIMINGS } from '../../core/combat/hitDelay';
import { getProjectileTiming } from '../../core/combat/weaponCombatData';
import type { NylocasStyle } from '../../npcs/nylocas/constants';
import type { PlayerEquipment } from '../../rs/model/PlayerModelLoader';
import type { NylocasRole } from './controls';

/**
 * The weapons the calls name. The numbers are the engine's own in `NYLOCAS_BOT_GEAR`, boosted and praying
 * (`arsenal.cache.test.ts` compares them).
 */
export type WeaponKey =
  | 'scythe'
  | 'bulwark'
  | 'sulphur'
  | 'claws'
  | 'clawSpec'
  | 'bow'
  | 'pipe'
  | 'chin'
  | 'ayak'
  | 'barrage';

export interface NylocasWeapon {
  readonly itemId: number;
  /** What the mark says. */
  readonly label: string;
  readonly style: NylocasStyle;
  readonly speed: number;
  readonly range: number;
  /** What it is loaded with, for the shot's looks. */
  readonly ammoId?: number;
  /** Against a small and a big. */
  readonly maxHit: readonly [number, number];
  readonly accuracy: readonly [number, number];
  /** Used for its special alone, which costs this much energy. */
  readonly specialEnergy?: number;
  /** Rolls for accuracy until one lands. */
  readonly attempts?: number;
  /** The least share of the maximum that a hit deals. */
  readonly leastShare?: number;
}

export const NYLOCAS_WEAPONS: Readonly<Record<WeaponKey, NylocasWeapon>> = {
  scythe: {
    itemId: 22325,
    label: 'SCYTHE',
    style: 'melee',
    speed: 5,
    range: 1,
    maxHit: [50, 50],
    accuracy: [0.99, 0.98],
  },
  // Used for Shield Bash. The accuracy is Pummel's, without the special's 20% more.
  bulwark: {
    itemId: 21015,
    label: "DINH'S SPEC",
    style: 'melee',
    speed: 5,
    range: 1,
    maxHit: [47, 47],
    accuracy: [0.99, 0.97],
    specialEnergy: 50,
  },
  sulphur: {
    itemId: 29084,
    label: 'SULPHUR',
    style: 'melee',
    speed: 4,
    range: 1,
    maxHit: [47, 47],
    accuracy: [0.99, 0.97],
  },
  claws: {
    itemId: 13652,
    label: 'CLAWS',
    style: 'melee',
    speed: 4,
    range: 1,
    maxHit: [45, 45],
    accuracy: [0.99, 0.97],
  },
  // Slice and Dice: the first of its four attempts to land deals half the maximum or more. What the later ones deal is left
  // out, as it is for a big, which that much kills.
  clawSpec: {
    itemId: 13652,
    label: 'CLAW SPEC',
    style: 'melee',
    speed: 4,
    range: 1,
    maxHit: [45, 45],
    accuracy: [0.99, 0.97],
    specialEnergy: 50,
    attempts: 4,
    leastShare: 0.5,
  },
  bow: {
    itemId: 20997,
    ammoId: 33595,
    label: 'BOW',
    style: 'range',
    speed: 5,
    range: 10,
    maxHit: [40, 40],
    accuracy: [0.99, 0.98],
  },
  pipe: {
    itemId: 12926,
    ammoId: 11230,
    label: 'PIPE',
    style: 'range',
    speed: 2,
    range: 5,
    maxHit: [34, 34],
    accuracy: [0.99, 0.96],
  },
  chin: {
    itemId: 11959,
    label: 'CHIN',
    style: 'range',
    speed: 3,
    range: 9,
    maxHit: [28, 28],
    accuracy: [0.99, 0.96],
  },
  ayak: {
    itemId: 31113,
    label: 'AYAK',
    style: 'mage',
    speed: 3,
    range: 8,
    maxHit: [38, 38],
    accuracy: [0.99, 0.96],
  },
  barrage: {
    itemId: 27624,
    label: 'BARRAGE',
    style: 'mage',
    speed: 5,
    range: 10,
    maxHit: [39, 39],
    accuracy: [0.99, 0.96],
  },
};

/** What each bot wears in the room: its role's set in `playerPresets.ts`, switched to the style it uses most. */
export const NYLOCAS_BOT_GEAR: Readonly<Record<NylocasRole, PlayerEquipment>> = {
  melee: {
    head: 28254, // Sanguine torva full helm
    cape: 21295, // Infernal cape
    amulet: 29801, // Amulet of rancour
    body: 30753, // Oathplate chest
    legs: 30756, // Oathplate legs
    hands: 22981, // Ferocious gloves
    boots: 31097, // Avernic treads (max)
    ring: 28307, // Ultor ring
  },
  range: {
    head: 11664, // Void ranger helm
    cape: 28955, // Blessed Dizana's quiver
    amulet: 33639, // Necklace of rupture
    body: 13072, // Elite void top
    legs: 13073, // Elite void robe
    hands: 8842, // Void knight gloves
    boots: 31097, // Avernic treads (max)
    ring: 25975, // Lightbearer
  },
  mage: {
    head: 11664, // Void ranger helm
    cape: 28955, // Blessed Dizana's quiver
    amulet: 12002, // Occult necklace
    body: 13072, // Elite void top
    legs: 13073, // Elite void robe
    shield: 27251, // Elidinis' ward (f)
    hands: 31106, // Confliction gauntlets
    boots: 31097, // Avernic treads (max)
    ring: 28307, // Ultor ring
  },
};

/** Ticks from launch to landing, as for the player's own attack with it. */
export function weaponHitDelay(weapon: WeaponKey, distance: number): number {
  const timing =
    weapon === 'barrage' ? PROJ_ANIM_TIMINGS.magic_spell : getProjectileTiming(NYLOCAS_WEAPONS[weapon].itemId);
  return timing ? hitDelayFromEndTime(calculateProjectileEndTime(timing, distance)) : 1;
}

/** Each hit's share of the weapon's maximum on one target. */
export function hitShares(weapon: WeaponKey, size: 1 | 2, place: number): readonly number[] {
  // The Scythe's three hits at 100%, 50% and 25%: all on a target of size 3, two on a size 2, one each on size 1s.
  if (weapon === 'scythe') return size === 2 ? [1, 0.5] : [[1, 0.5, 0.25][place]];
  // Shield Bash hits its target twice, the others once.
  if (weapon === 'bulwark') return place === 0 ? [1, 1] : [1];
  // The sulphur blades hit twice, each to half the maximum.
  if (weapon === 'sulphur') return [0.5, 0.5];
  return [1];
}

/** How likely one hit is to land. */
export function landChance(weapon: WeaponKey, size: 1 | 2): number {
  const { accuracy, attempts = 1 } = NYLOCAS_WEAPONS[weapon];
  return 1 - (1 - accuracy[size - 1]) ** attempts;
}

const killChances = new Map<string, number>();

/** How likely one attack is to take `hp` or more off a target. `place` is its place in the area. */
export function killChance(weapon: WeaponKey, size: 1 | 2, hp: number, place: number): number {
  const key = `${weapon} ${size} ${hp} ${place}`;
  const known = killChances.get(key);
  if (known !== undefined) return known;
  const accuracy = landChance(weapon, size);
  const { leastShare = 0 } = NYLOCAS_WEAPONS[weapon];
  // The chance of each amount of damage so far, from 0 to `hp` and over.
  let chances = [1, ...Array<number>(hp).fill(0)];
  for (const share of hitShares(weapon, size, place)) {
    const max = Math.floor(NYLOCAS_WEAPONS[weapon].maxHit[size - 1] * share);
    const after = Array<number>(hp + 1).fill(0);
    for (const [dealt, chance] of chances.entries()) {
      after[dealt] += chance * (1 - accuracy);
      const least = Math.floor(max * leastShare);
      for (let roll = least; roll <= max; roll++) {
        after[Math.min(hp, dealt + Math.max(1, roll))] += (chance * accuracy) / (max - least + 1);
      }
    }
    chances = after;
  }
  killChances.set(key, chances[hp]);
  return chances[hp];
}
