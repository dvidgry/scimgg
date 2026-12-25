import { beforeAll, describe, expect, it } from 'vitest';
import type { ObjTypeLoader } from '../../../rs/config/objtype/ObjTypeLoader';
import { loadCacheLoaders, REAL_CACHE_TEST_TIMEOUT_MS, skipWithoutRealCache } from '../../../test/helpers/real-cache';
import { playGuideRoom } from './guideRoom';

const SEEDS = [1, 2, 3, 4, 5, 6];
/** Whole rooms, on a machine busy with the rest of the suite. */
const ROOMS_TIMEOUT_MS = 60_000;

describe.skipIf(skipWithoutRealCache('pinned'))("the Nylocas Guide's auto mode on the loadouts' own supplies", () => {
  let objTypeLoader: ObjTypeLoader;
  beforeAll(async () => {
    ({ objTypeLoader } = await loadCacheLoaders('pinned'));
  }, REAL_CACHE_TEST_TIMEOUT_MS);

  it.each([
    ['melee', 'melee'],
    ['melee', 'meleeTorva'],
    ['range', 'range'],
    ['mage', 'mage'],
  ] as const)(
    'clears the room as %s in the %s set, on the calls and with few stalls',
    (role, loadout) => {
      const rooms = SEEDS.map((seed) => playGuideRoom(objTypeLoader, role, seed, undefined, loadout));
      for (const { room, lowestHp } of rooms) {
        expect(room.bossTick).not.toBeNull();
        expect(room.wave).toBe(31);
        expect(lowestHp).toBeGreaterThan(0);
        expect(room.calls.hit / (room.calls.hit + room.calls.missed)).toBeGreaterThan(0.8);
      }
      // Waves 28 on stall in good rooms too (docs/encounters/nylocas-facts-spec.md).
      const early = rooms.flatMap(({ room }) => room.stalls).filter(({ wave }) => wave < 28);
      expect(early.length).toBeLessThanOrEqual(SEEDS.length);
    },
    ROOMS_TIMEOUT_MS,
  );
});
