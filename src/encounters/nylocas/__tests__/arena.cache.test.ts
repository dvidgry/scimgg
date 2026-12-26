import { afterEach, describe, expect, it } from 'vitest';
import { hasLineOfSight } from '../../../core/combat/distance';
import { getArenaConfig, setArenaConfig } from '../../../core/constants';
import { SimulationEngine } from '../../../core/SimulationEngine';
import type { WorldState } from '../../../core/WorldState';
import { EQUIPMENT_PRESETS } from '../../../data/playerPresets';
import { createNylo } from '../../../npcs/nylocas/nylo';
import { CollisionFlag } from '../../../rs/collision/CollisionFlag';
import { analyzeWalkability } from '../../../rs/collision/WalkabilityAnalyzer';
import { ArchiveLocTypeLoader } from '../../../rs/config/loctype/LocTypeLoader';
import { MapLoader } from '../../../rs/map/MapLoader';
import {
  loadCacheLoaders,
  openRealCache,
  REAL_CACHE_TEST_TIMEOUT_MS,
  skipWithoutRealCache,
} from '../../../test/helpers/real-cache';
import type { Coordinate } from '../../../types/simulation';
import { nylocasArena } from '../arena';
import { NYLOCAS_WEAPONS } from '../arsenal';
import { NYLOCAS_MAP_SQUARE, NYLOCAS_ROOM, ROOM_FLOOR } from '../constants';
import { NYLOCAS_BOTS_KEY } from '../controls';
import { NylocasEncounter } from '../NylocasEncounter';

const CONFIG_INDEX = 2;
const LOC_ARCHIVE = 6;
const MAP_INDEX = 5;

/** The tiles a lane's Nylocas walk, from where they spawn to the gate. */
const LANE_TILES: readonly Coordinate[] = Array.from({ length: 10 }, (_, back) => back).flatMap(
  (back): Coordinate[] => [
    [NYLOCAS_ROOM.maxX + 1 + back, 24],
    [NYLOCAS_ROOM.maxX + 1 + back, 25],
    [NYLOCAS_ROOM.minX - 1 - back, 24],
    [NYLOCAS_ROOM.minX - 1 - back, 25],
    [31, NYLOCAS_ROOM.minY - 1 - back],
    [32, NYLOCAS_ROOM.minY - 1 - back],
  ],
);

async function bakeRoom() {
  const { cache, info } = await openRealCache([CONFIG_INDEX, MAP_INDEX], 'pinned');
  const maps = new MapLoader(cache.getIndex(MAP_INDEX));
  const locTypes = new ArchiveLocTypeLoader(info, cache.getIndex(CONFIG_INDEX).getArchive(LOC_ARCHIVE));
  const { x, y } = NYLOCAS_MAP_SQUARE;
  const mapData = await maps.loadMapSquare(x, y);
  const locations = await maps.loadLocations(x, y);
  if (!mapData || !locations) throw new Error('The pinned cache has no Nylocas map square');
  return analyzeWalkability(mapData, locations, (id) => locTypes.load(id));
}

const outside = getArenaConfig();
afterEach(() => setArenaConfig(outside, true));

describe.skipIf(skipWithoutRealCache('pinned'))('the room on the pinned cache', () => {
  it(
    'has for its floor every tile of the room the map leaves unblocked, and no other',
    async () => {
      const { collisionMap } = await bakeRoom();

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

  it(
    'has line of sight from the floor to the same tiles of the lanes and the room as the map',
    async () => {
      const baked = await bakeRoom();
      const seen = () =>
        ROOM_FLOOR.flatMap((from) =>
          [...LANE_TILES, ...ROOM_FLOOR].filter((to) => hasLineOfSight(...from, ...to)).map((to) => `${from} to ${to}`),
        );
      setArenaConfig(baked);
      const inGame = seen();
      setArenaConfig(nylocasArena());
      expect(seen()).toEqual(inGame);
      expect(inGame).toContain('26,24 to 18,24');
      expect(inGame).not.toContain('26,23 to 18,24');
    },
    REAL_CACHE_TEST_TIMEOUT_MS,
  );

  it(
    "has the player's shot at one in its lane wait for a tile in front of the gate",
    async () => {
      const { objTypeLoader } = await loadCacheLoaders('pinned');
      const encounter = new NylocasEncounter({}, 1);
      const mechanics = { infiniteHealth: true, [NYLOCAS_BOTS_KEY]: false };
      encounter.configureRunStart(mechanics);
      const engine = new SimulationEngine({ encounter, startPos: [26, 21], objTypeLoader, combatSeed: 1, mechanics });
      engine.setEquipment({ ...EQUIPMENT_PRESETS.nylocas.mage.equipment, weapon: NYLOCAS_WEAPONS.ayak.itemId });
      engine.advanceTick([26, 21]);
      (Reflect.get(engine, 'worldState') as WorldState).registerNpc(
        createNylo({
          id: 'target',
          // In range from the start: only the wall holds the shot up.
          position: [19, 24],
          size: 2,
          spawnTick: engine.currentTick,
          state: { wave: 5, lane: 'west', split: false, styles: ['mage'], aggressive: false, pillar: 'southWest' },
        }),
      );
      engine.applyAction({ type: 'attackTarget', targetId: 'target' });
      const ready = engine.getState().playerNextAttackTick;
      for (let tick = 0; tick < 4 && engine.getState().playerNextAttackTick === ready; tick++) {
        engine.advanceTick(engine.getState().playerPosition);
      }
      expect(engine.getState().playerNextAttackTick).not.toBe(ready);
      expect(engine.getState().playerPosition).toEqual([26, 24]);
    },
    REAL_CACHE_TEST_TIMEOUT_MS,
  );
});
