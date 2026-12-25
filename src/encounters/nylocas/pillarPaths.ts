import type { NylocasLane, PillarKey } from '../../npcs/nylocas/constants';
import type { WaveNylo } from './waves';

/**
 * Which pillar each wave Nylocas goes to. Each always goes to the same one (Blert guide), but no source lists them. The
 * ones in `KNOWN` were seen in replays, but for the 12 and 15 bigs, which a player of the role gave. A pair splits, each
 * to the pillar on its own side: seen for 22 south in a replay (B255 in docs/encounters/nylocas-facts-spec.md), and the
 * other pairs follow it as a simulator policy. So is a single's, which alternates by wave.
 */
const LANE_PILLARS: Readonly<Record<NylocasLane, readonly [PillarKey, PillarKey]>> = {
  east: ['northEast', 'southEast'],
  south: ['southEast', 'southWest'],
  west: ['southWest', 'northWest'],
};

const KNOWN: Readonly<Record<string, PillarKey>> = {
  '1 south': 'northEast',
  '2 west': 'northEast',
  '3 west': 'northEast',
  '4 east': 'northEast',
  '5 east': 'northEast',
  '12 south': 'southWest',
  '15 south': 'southWest',
  '17 east': 'southWest',
  '17 south': 'southWest',
  '17 west': 'southWest',
  '21 south': 'southEast',
};

export function pillarFor(wave: number, lane: NylocasLane, slot: 0 | 1, nylos: readonly WaveNylo[]): PillarKey {
  const known = KNOWN[`${wave} ${lane}`];
  if (known) return known;
  const [first, second] = LANE_PILLARS[lane];
  if (nylos.filter((nylo) => nylo.lane === lane).length > 1) {
    return slot === 0 ? first : second;
  }
  const odd = wave % 2 === 1;
  if (lane === 'south') return odd ? second : first;
  return odd ? first : second;
}
