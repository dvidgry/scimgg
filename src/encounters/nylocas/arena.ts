import type { ArenaConfig } from '../../core/arena/ArenaConfig';
import { CollisionFlag } from '../../rs/collision/CollisionFlag';
import { type CollisionMap, createCollisionMap } from '../../rs/collision/WalkabilityAnalyzer';
import { NYLOCAS_ROOM, ROOM_FLOOR } from './constants';

const MAP_SIZE = 64;

/**
 * What stops shots (cache 2772): the wall on both sides of each gate, and the blocks behind the pillars. A gate's own two
 * tiles do not, so down a lane there is line of sight only from about square in front of it. Pillars and the bare terrain
 * stop none.
 */
const SIGHT_BLOCKERS: readonly { readonly x: readonly number[]; readonly y: readonly number[] }[] = [
  { x: [NYLOCAS_ROOM.minX - 1, NYLOCAS_ROOM.maxX + 1], y: [21, 22, 23, 26, 27, 28] },
  { x: [28, 29, 30, 33, 34, 35], y: [NYLOCAS_ROOM.minY - 1] },
  { x: [22, 23, 24, 39, 40, 41], y: [18, 19, 20, 29, 30, 31] },
  { x: [25, 26, 27, 36, 37, 38], y: [15, 16, 17] },
];

/** Only what stops shots: what stops a step is the walkable set, which Nylocas come from outside of. */
const SIGHT = ((): CollisionMap => {
  const map = createCollisionMap(MAP_SIZE, MAP_SIZE);
  for (const { x: xs, y: ys } of SIGHT_BLOCKERS)
    for (const x of xs) for (const y of ys) map.flag(x, y, CollisionFlag.OBJECT_PROJECTILE_BLOCKER);
  return map;
})();

/**
 * The room during the waves, without the passage north that the barrier closes. The encounter's own, because its floor is
 * made of objects over bare terrain, and the cache bake walks only on terrain with an underlay.
 */
export function nylocasArena(): ArenaConfig {
  return {
    bounds: { ...NYLOCAS_ROOM, width: 12, height: 12 },
    walkableTiles: new Set(ROOM_FLOOR.map(([x, y]) => `${x},${y}`)),
    collisionMap: SIGHT,
  };
}
