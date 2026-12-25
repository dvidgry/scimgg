import type { NylocasLane, PillarKey } from '../../npcs/nylocas/constants';

/**
 * Which pillar each wave Nylocas goes to; `*` goes for a player. Laid out as the waves are (`waves.ts`): `east | south |
 * west`, a pair north, south in the east, east, west in the south, and south, north in the west. Each always goes to the
 * same one (Blert guide). Read off five recorded rooms: docs/encounters/nylocas-pathing.md.
 */
const PILLAR_ROWS = [
  'NW | NE | *',
  'SE | * | NE',
  '* | SE | NE',
  'NE | SW | NW',
  'NE | SE | SW',
  'SE | NW | NE',
  'NW | NE + * | -',
  'SE | NW | *',
  'NW | - | NE + *',
  '* + NE | SE + SW | * + NW',
  '* + NE | SE + SW | *',
  '* + NE | SW | * + NW',
  '* | SE + SW | * + NW',
  '* | SE + SW | * + NW',
  '* + NE | SW | * + NW',
  'NE | SW | NW',
  'NE | SE | SW',
  'NW | SW | *',
  '* | SE | NE',
  'NE | * | NW',
  'NE + * | SE + * | SW + NW',
  '* | SE + SW | SW',
  'NE | * | SW + NW',
  '* | * | *',
  'SE | SW | *',
  'NE | SW | *',
  'SE | * | NW',
  'NE + SE | SE + SW | * + NW',
  'NE + * | SE | SW + *',
  '* | SE + SW | SW',
  'NE + SE | SE + SW | SW + NW',
] as const;

const PILLARS: Readonly<Record<string, PillarKey>> = {
  NE: 'northEast',
  SE: 'southEast',
  SW: 'southWest',
  NW: 'northWest',
};

const LANE_COLUMN: Readonly<Record<NylocasLane, number>> = { east: 0, south: 1, west: 2 };

const LANE_PILLARS = PILLAR_ROWS.map((row) => row.split(' | ').map((cell) => cell.split(' + ')));

/** Null for one that goes for a player. */
export function pillarFor(wave: number, lane: NylocasLane, slot: 0 | 1): PillarKey | null {
  return PILLARS[LANE_PILLARS[wave - 1][LANE_COLUMN[lane]][slot]] ?? null;
}
