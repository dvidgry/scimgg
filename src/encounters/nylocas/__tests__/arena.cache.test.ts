import { describe, expect, it } from 'vitest';
import { CollisionFlag } from '../../../rs/collision/CollisionFlag';
import { analyzeWalkability } from '../../../rs/collision/WalkabilityAnalyzer';
import { ArchiveLocTypeLoader } from '../../../rs/config/loctype/LocTypeLoader';
import { MapLoader } from '../../../rs/map/MapLoader';
import { openRealCache, REAL_CACHE_TEST_TIMEOUT_MS, skipWithoutRealCache } from '../../../test/helpers/real-cache';
import { nylocasArena } from '../arena';
import { NYLOCAS_MAP_SQUARE, NYLOCAS_ROOM } from '../constants';

const CONFIG_INDEX = 2;
const LOC_ARCHIVE = 6;
const MAP_INDEX = 5;

describe.skipIf(skipWithoutRealCache('pinned'))("the room's floor on the pinned cache", () => {
  it(
    'is every tile of the room the map leaves unblocked, and no other',
    async () => {
      const { cache, info } = await openRealCache([CONFIG_INDEX, MAP_INDEX], 'pinned');
      const maps = new MapLoader(cache.getIndex(MAP_INDEX));
      const locTypes = new ArchiveLocTypeLoader(info, cache.getIndex(CONFIG_INDEX).getArchive(LOC_ARCHIVE));
      const { x, y } = NYLOCAS_MAP_SQUARE;
      const mapData = await maps.loadMapSquare(x, y);
      const locations = await maps.loadLocations(x, y);
      if (!mapData || !locations) throw new Error('The pinned cache has no Nylocas map square');
      const { collisionMap } = analyzeWalkability(mapData, locations, (id) => locTypes.load(id));

      const open: string[] = [];
      for (let tileX = NYLOCAS_ROOM.minX; tileX <= NYLOCAS_ROOM.maxX; tileX++) {
        for (let tileY = NYLOCAS_ROOM.minY; tileY <= NYLOCAS_ROOM.maxY; tileY++) {
          if (!collisionMap.hasFlag(tileX, tileY, CollisionFlag.FLOOR_BLOCKED | CollisionFlag.OBJECT)) {
            open.push(`${tileX},${tileY}`);
          }
        }
      }
      expect([...(nylocasArena().walkableTiles ?? [])].sort()).toEqual(open.sort());
    },
    REAL_CACHE_TEST_TIMEOUT_MS,
  );
});
