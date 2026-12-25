import type { NylocasLane, PillarKey } from '../../npcs/nylocas/constants';
import type { WaveNylo } from './waves';

/**
 * Which pillar each wave Nylocas goes to. Each always goes to the same one (Blert guide), but no source lists them. The
 * overrides were seen in replays; the rest is a simulator policy: a pair splits to its lane's two pillars, and a single
 * alternates between them by wave.
 */
const LANE_PILLARS: Readonly<Record<NylocasLane, readonly [PillarKey, PillarKey]>> = {
  east: ['northEast', 'southEast'],
  south: ['southEast', 'southWest'],
  west: ['southWest', 'northWest'],
};

const SEEN: Readonly<Record<string, PillarKey>> = {
  '1 south': 'northEast',
  '2 west': 'northEast',
  '3 west': 'northEast',
  '4 east': 'northEast',
  '5 east': 'northEast',
  '17 east': 'southWest',
  '17 south': 'southWest',
  '17 west': 'southWest',
  '21 south': 'southEast',
};

export function pillarFor(wave: number, lane: NylocasLane, slot: 0 | 1, nylos: readonly WaveNylo[]): PillarKey {
  const seen = SEEN[`${wave} ${lane}`];
  if (seen) return seen;
  const [first, second] = LANE_PILLARS[lane];
  if (nylos.filter((nylo) => nylo.lane === lane).length > 1) {
    // The south pair crosses. Not seen; but a player of the role scythes both 22s 11 ticks after they spawn, when two that
    // went each to the pillar on its own side would be three tiles apart.
    return (slot === 0) === (lane !== 'south') ? first : second;
  }
  const odd = wave % 2 === 1;
  if (lane === 'south') return odd ? second : first;
  return odd ? first : second;
}
