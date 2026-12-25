import { beforeAll, describe, expect, it } from 'vitest';
import type { NpcActor } from '../../../core/actors/NpcActor';
import { getPlayerEffectiveCombatParams } from '../../../core/combat/weaponCombatData';
import { SimulationEngine } from '../../../core/SimulationEngine';
import type { WorldState } from '../../../core/WorldState';
import { EQUIPMENT_PRESETS } from '../../../data/playerPresets';
import { createNylo } from '../../../npcs/nylocas/nylo';
import type { ObjTypeLoader } from '../../../rs/config/objtype/ObjTypeLoader';
import { loadCacheLoaders, REAL_CACHE_TEST_TIMEOUT_MS, skipWithoutRealCache } from '../../../test/helpers/real-cache';
import { createEmptyCombatSupplies } from '../../../types/encounterLoadout';
import { PrayerType } from '../../../types/simulation';
import { NYLOCAS_BOT_GEAR, NYLOCAS_WEAPONS, type WeaponKey } from '../arsenal';
import type { NylocasRole } from '../controls';
import { NylocasEncounter } from '../NylocasEncounter';

/** Whose gear a bot's weapon is rolled in, with that style's best prayer. */
const WEARER: Readonly<Record<WeaponKey, NylocasRole>> = {
  scythe: 'melee',
  bulwark: 'melee',
  sulphur: 'melee',
  claws: 'melee',
  bow: 'range',
  pipe: 'range',
  chin: 'range',
  ayak: 'mage',
  barrage: 'mage',
};
const PRAYER = { melee: PrayerType.Piety, range: PrayerType.Rigour, mage: PrayerType.Augury } as const;

describe.skipIf(skipWithoutRealCache('pinned'))("the bots' weapons on the pinned cache", () => {
  let objTypeLoader: ObjTypeLoader;
  beforeAll(async () => {
    ({ objTypeLoader } = await loadCacheLoaders('pinned'));
  }, REAL_CACHE_TEST_TIMEOUT_MS);

  function project(key: WeaponKey, size: 1 | 2) {
    const role = WEARER[key];
    const { style, itemId } = NYLOCAS_WEAPONS[key];
    const preset = EQUIPMENT_PRESETS.nylocas[role];
    const engine = new SimulationEngine({ encounter: new NylocasEncounter({}, 1), startPos: [32, 25], objTypeLoader });
    const { shield, ...worn } = NYLOCAS_BOT_GEAR[role];
    engine.setEquipment({ ...worn, ...(key === 'ayak' || key === 'barrage' ? { shield } : {}), weapon: itemId });
    engine.setInventory(preset.inventory);
    engine.setCombatSupplies({ ...createEmptyCombatSupplies(), ...preset.supplies });
    engine.applyPrepotEffects();
    const world = Reflect.get(engine, 'worldState') as WorldState;
    const nylo: NpcActor = createNylo({
      id: 'target',
      position: [33, 25],
      size,
      spawnTick: 0,
      state: { wave: 1, lane: 'east', split: false, styles: [style], aggressive: false, pillar: 'northEast' },
    });
    world.registerNpc(nylo);
    engine.setAttackTarget('target');
    const player = world.getPlayer()!;
    player.boostPrayers = [PRAYER[style]];
    return {
      projection: engine.getAdjustedTheoreticalDps()!,
      range: getPlayerEffectiveCombatParams(player).attackRange,
    };
  }

  it.each(
    Object.keys(NYLOCAS_WEAPONS) as WeaponKey[],
  )('%s has the engine speed, range, max hit and accuracy', (key) => {
    const weapon = NYLOCAS_WEAPONS[key];
    const [small, big] = [project(key, 1), project(key, 2)];
    expect({
      speed: small.projection.attackSpeedTicks,
      range: small.range,
      maxHit: [small, big].map(({ projection }) => projection.baseMaxHit),
      accuracy: [small, big].map(({ projection }) => Math.round(projection.accuracy * 100) / 100),
    }).toEqual({ speed: weapon.speed, range: weapon.range, maxHit: weapon.maxHit, accuracy: weapon.accuracy });
  });
});
