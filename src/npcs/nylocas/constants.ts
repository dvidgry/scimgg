import type { Coordinate } from '../../types/simulation';

/** docs/encounters/nylocas-facts-spec.md. Tiles are local to map square (51, 66). */

export type NylocasStyle = 'melee' | 'range' | 'mage';
export type NylocasLane = 'east' | 'south' | 'west';
export type PillarKey = 'northEast' | 'southEast' | 'southWest' | 'northWest';

export const NYLOCAS_STYLES: readonly NylocasStyle[] = ['melee', 'range', 'mage'];

const STYLE_OFFSET: Readonly<Record<NylocasStyle, number>> = { melee: 0, range: 1, mage: 2 };
const FIRST_NYLOCAS_NPC_ID = 8342;

export function nylocasNpcId(style: NylocasStyle, size: 1 | 2, aggressive: boolean): number {
  return FIRST_NYLOCAS_NPC_ID + STYLE_OFFSET[style] + (size === 2 ? 3 : 0) + (aggressive ? 6 : 0);
}

export const NYLOCAS_NAMES: Readonly<Record<NylocasStyle, string>> = {
  melee: 'Nylocas Ischyros',
  range: 'Nylocas Toxobolos',
  mage: 'Nylocas Hagios',
};

/** Trio hitpoints. */
export const NYLOCAS_HP = { 1: 8, 2: 16 } as const;
export const NYLOCAS_MAX_HIT = { 1: 17, 2: 24 } as const;
export const NYLOCAS_ATTACK_SPEED = 3;

/** Ages count from the spawn tick as 0. */
export const FLICKER_MIDDLE_AGE = 5;
export const FLICKER_FINAL_AGE = 7;
export const EXPLOSION_AGE = 51;
export const EXPLOSION_REMOVAL_AGE = { 1: 52, 2: 55 } as const;
export const EXPLOSION_MAX_HIT = { 1: 18, 2: 21 } as const;
/** Ticks from 0 hitpoints to removal. */
export const DEATH_REMOVAL_TICKS = { small: 2, bigStanding: 6, bigWalking: 7 } as const;
/** From a big's south-west tile. */
export const SPLIT_OFFSETS: readonly Coordinate[] = [
  [-1, 0],
  [0, 0],
  [1, 0],
  [0, 1],
  [1, 1],
  [2, 1],
];

/** The age at which one coming down its lane is on the last tile before the floor. */
export const LANE_END_AGE = 8;

export const LANE_SPAWNS: Readonly<
  Record<
    NylocasLane,
    { readonly small: readonly [Coordinate, Coordinate]; readonly big: Coordinate; readonly step: Coordinate }
  >
> = {
  east: {
    small: [
      [46, 25],
      [46, 24],
    ],
    big: [45, 24],
    step: [-1, 0],
  },
  south: {
    small: [
      [32, 9],
      [31, 9],
    ],
    big: [31, 9],
    step: [0, 1],
  },
  west: {
    small: [
      [17, 24],
      [17, 25],
    ],
    big: [17, 24],
    step: [1, 0],
  },
};

/** The floor's north-east tile, before the notches for the pillars. */
export const LAST_FLOOR_TILE: Coordinate = [37, 30];

export interface NylocasPillar {
  readonly key: PillarKey;
  /** South-west tile of the 3x3 Support. */
  readonly position: Coordinate;
  /** Where smalls stand against it, and the south-west tiles bigs stand on, read off replays. */
  readonly smallTiles: readonly Coordinate[];
  readonly bigTiles: readonly Coordinate[];
}

export const NYLOCAS_PILLARS: readonly NylocasPillar[] = [
  {
    key: 'northEast',
    position: [36, 29],
    smallTiles: [
      [37, 28],
      [36, 28],
      [35, 29],
      [35, 30],
    ],
    bigTiles: [
      [36, 27],
      [35, 27],
      [34, 28],
      [34, 29],
    ],
  },
  {
    key: 'southEast',
    position: [36, 18],
    smallTiles: [
      [37, 21],
      [36, 21],
      [35, 20],
      [35, 19],
    ],
    bigTiles: [
      [36, 21],
      [35, 21],
      [34, 20],
      [34, 19],
    ],
  },
  {
    key: 'southWest',
    position: [25, 18],
    smallTiles: [
      [26, 21],
      [27, 21],
      [28, 20],
      [28, 19],
    ],
    bigTiles: [
      [26, 21],
      [27, 21],
      [28, 20],
      [28, 19],
    ],
  },
  {
    key: 'northWest',
    position: [25, 29],
    smallTiles: [
      [26, 28],
      [27, 28],
      [28, 29],
      [28, 30],
    ],
    bigTiles: [
      [26, 27],
      [27, 27],
      [28, 28],
      [28, 29],
    ],
  },
];

/** The client's own names for these (`gameval`): `TOP_SPIDER_*` sequences and `TOB_NYLOCAS_*` graphics. */
export const NYLOCAS_VISUALS: Readonly<
  Record<
    NylocasStyle,
    {
      readonly idle: number;
      readonly walk: number;
      readonly attack: number;
      readonly death: number;
      readonly explode: number;
      readonly deathGraphic: number;
      readonly explodeGraphic: number;
    }
  >
> = {
  melee: { idle: 8002, walk: 8003, attack: 8004, death: 8005, explode: 8006, deathGraphic: 1562, explodeGraphic: 1565 },
  range: { idle: 7993, walk: 7997, attack: 7999, death: 7998, explode: 8000, deathGraphic: 1563, explodeGraphic: 1566 },
  mage: { idle: 7988, walk: 7987, attack: 7989, death: 7991, explode: 7992, deathGraphic: 1564, explodeGraphic: 1567 },
};
/** `TOB_NYLOCAS_RANGEDPROJECTILE_SIZE1` and `_SIZE2`. */
export const NYLOCAS_RANGED_PROJECTILES = { 1: 1559, 2: 1561 } as const;
/** `TOB_NYLOCAS_SUPPORT`, the target standing on each pillar. */
export const NYLOCAS_SUPPORT_NPC_ID = 8358;
export const NYLOCAS_SUPPORT_SIZE = 3;

/**
 * Simulator policies: no source gives these (docs/encounters/nylocas-open-questions.md). The pillar numbers are
 * fitted to the pillar bars in the two example videos.
 */
export const SUPPORT_MAX_HP = 200;
export const SUPPORT_HIT_MAX = { 1: 2, 2: 4 } as const;
export const SUPPORT_COLLAPSE_MAX_HIT = 50;
/** Tiles from which an aggressive ranged or magic one attacks. */
export const AGGRESSIVE_ATTACK_RANGE = 4;
/** Tiles an explosion reaches. */
export const EXPLOSION_RADIUS = 1;
