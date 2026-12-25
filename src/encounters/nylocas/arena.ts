import type { ArenaConfig } from '../../core/arena/ArenaConfig';
import { NYLOCAS_ROOM, ROOM_FLOOR } from './constants';

/**
 * The room during the waves, without the passage north that the barrier closes. The encounter's own, because its floor is
 * made of objects over bare terrain, and the cache bake walks only on terrain with an underlay.
 */
export function nylocasArena(): ArenaConfig {
  return {
    bounds: { ...NYLOCAS_ROOM, width: 12, height: 12 },
    walkableTiles: new Set(ROOM_FLOOR.map(([x, y]) => `${x},${y}`)),
    collisionMap: null,
  };
}
