import { beforeAll, describe, expect, it } from 'vitest';
import { hasLineOfSightToNpc } from '../../../core/combat/distance';
import type { ObjTypeLoader } from '../../../rs/config/objtype/ObjTypeLoader';
import { loadCacheLoaders, REAL_CACHE_TEST_TIMEOUT_MS, skipWithoutRealCache } from '../../../test/helpers/real-cache';
import { NYLOCAS_WEAPONS } from '../arsenal';
import { NYLOCAS_THRALL } from '../casts';
import { isRoomFloor, NYLOCAS_KIND } from '../constants';
import { goalBossTick, type NylocasGoal } from '../goals';
import { nylocasOf, playGuideRoom } from './guideRoom';

const SEEDS = [1, 2, 3, 4, 5, 6];
/** Whole rooms, on a machine busy with the rest of the suite. */
const ROOMS_TIMEOUT_MS = 60_000;

describe.skipIf(skipWithoutRealCache('pinned'))("the Nylocas Guide's auto mode on the loadouts' own supplies", () => {
  let objTypeLoader: ObjTypeLoader;
  beforeAll(async () => {
    ({ objTypeLoader } = await loadCacheLoaders('pinned'));
  }, REAL_CACHE_TEST_TIMEOUT_MS);

  it.each([
    'melee',
    'range',
  ] as const)('casts the spells as %s, and keeps the countdown to the next hit true', (role) => {
    const casts: string[] = [];
    let held = 0;
    playGuideRoom(objTypeLoader, role, 1, (state, inputs) => {
      for (const input of inputs) if (input.type === 'cast') casts.push(input.spell);
      const { now } = nylocasOf(state);
      // A swap holds the attack back, and the call after it must say so.
      if (state.combatTimers.lunar?.swapBook && now) {
        held++;
        expect(state.currentTick + 1 + now.ticks).toBeGreaterThanOrEqual(state.playerNextAttackTick);
      }
    });
    expect(casts.slice(0, 3)).toEqual(['Spellbook Swap', NYLOCAS_THRALL, 'Vengeance']);
    expect(casts.filter((spell) => spell === 'Death Charge').length).toBeGreaterThan(0);
    // Each swap was used for one Arceuus spell.
    const swapped = casts.filter((spell) => spell === 'Spellbook Swap').length;
    expect(casts.filter((spell) => spell === NYLOCAS_THRALL || spell === 'Death Charge')).toHaveLength(swapped);
    expect(held).toBeGreaterThan(0);
  });

  it.each(SEEDS)('prefires 4 S big and 5 W big at the gate the first tick they can be hit, room %i', (seed) => {
    const shots: { tick: number; tile: readonly number[]; weapon: number | null | undefined }[] = [];
    let ready = 0;
    playGuideRoom(objTypeLoader, 'melee', seed, (state) => {
      const { currentTick: tick, playerNextAttackTick, playerPosition: tile, playerEquipment } = state;
      if (playerNextAttackTick !== ready && tick > 0) shots.push({ tick, tile, weapon: playerEquipment.weapon });
      ready = playerNextAttackTick;
    });
    // Wave n of the first five spawns on tick 4n.
    const [south, west] = [17, 21].map((tick) => shots.find((shot) => shot.tick === tick));
    expect(south).toMatchObject({ weapon: NYLOCAS_WEAPONS.ayak.itemId });
    expect(south?.tile[1]).toBe(19);
    expect(west).toMatchObject({ weapon: NYLOCAS_WEAPONS.bow.itemId });
    expect(west?.tile[0]).toBe(26);
  });

  it.each(SEEDS)("plays the ranger's own notes, room %i", (seed) => {
    const shots: {
      wave: number;
      lane: string;
      size: number;
      weapon: string;
      worn: readonly unknown[];
      tick: number;
    }[] = [];
    const waves = new Map<number, number>();
    let due: (typeof shots)[number] | null = null;
    let ready = 0;
    let charged = 0;
    let energy = 0;
    playGuideRoom(objTypeLoader, 'range', seed, (state, inputs) => {
      const { now, wave } = nylocasOf(state);
      const { currentTick: tick, playerNextAttackTick, playerEquipment } = state;
      if (!waves.has(wave)) waves.set(wave, tick);
      if (due && playerNextAttackTick !== ready) shots.push({ ...due, worn: Object.values(playerEquipment) });
      ready = playerNextAttackTick;
      energy = state.specialAttack.energy;
      if (!charged && inputs.some((input) => input.type === 'cast' && input.spell === 'Death Charge')) charged = tick;
      due = now && now.ticks === 0 && !now.split && now.called ? { ...now, worn: [], tick } : null;
    });
    const shot = (wave: number, lane: string, size: number, weapon: string) =>
      shots.find((one) => one.wave === wave && one.lane === lane && one.size === size && one.weapon === weapon);
    // Inputs made while a wave's first tick shows land on the first tick it can be hit.
    for (const [wave, lane, weapon] of [
      [7, 'south', 'bow'],
      [9, 'west', 'chin'],
      [23, 'south', 'bow'],
    ] as const) {
      expect(shot(wave, lane, 2, weapon)?.tick, `${wave} ${lane}`).toBe(waves.get(wave));
    }
    const melee = [22325, 28254, 30753, 30756, 21295, 29801, 22981];
    expect(shot(12, 'west', 1, 'scythe')?.worn).toEqual(expect.arrayContaining(melee));
    const claws = shot(20, 'west', 2, 'clawSpec');
    expect(claws).toBeDefined();
    expect(charged).toBeGreaterThan(claws!.tick);
    // "Costs nothing": it is all back for the boss.
    expect(energy).toBe(100);
  });

  it('counts down to the tick the splits drop', () => {
    let known = new Set<string>();
    let due: number | null = null;
    let drops = 0;
    playGuideRoom(objTypeLoader, 'melee', 1, (state) => {
      const { now, marks } = nylocasOf(state);
      if (due === state.currentTick) {
        expect(marks.some(({ npcId, split }) => split && !known.has(npcId))).toBe(true);
        drops++;
      }
      known = new Set(marks.map(({ npcId }) => npcId));
      if (now?.dropsIn !== undefined) {
        expect(now.dropsIn).toBeGreaterThan(0);
        due = state.currentTick + now.dropsIn;
      } else due = null;
    });
    expect(drops).toBeGreaterThan(0);
  });

  it('has nobody shoot down a lane through the wall beside its gate', () => {
    let shots = 0;
    playGuideRoom(objTypeLoader, 'melee', 1, ({ encounter, npcs }) => {
      if (encounter.kind !== NYLOCAS_KIND) return;
      for (const { tile, attackedId } of encounter.state.bots) {
        const target = npcs.find(({ id }) => id === attackedId);
        if (!target || isRoomFloor(target.position)) continue;
        shots++;
        expect(hasLineOfSightToNpc(...tile, ...target.position, target.size), `${tile} to ${target.position}`).toBe(
          true,
        );
      }
    });
    expect(shots).toBeGreaterThan(0);
  });

  it('has the melee beside a dying big as its splits drop, and hitting one at once', () => {
    let met = 0;
    // It comes about in one room of three.
    for (let seed = 1; seed <= 20; seed++) {
      let known = new Set<string>();
      let wasReady = false;
      playGuideRoom(objTypeLoader, 'melee', seed, (state) => {
        const { now, marks } = nylocasOf(state);
        const [x, y] = state.playerPosition;
        const dropped = marks.filter(({ npcId, split }) => split && !known.has(npcId)).map(({ npcId }) => npcId);
        const isNear = state.npcs.some(
          ({ id, position }) =>
            dropped.includes(id) && Math.max(Math.abs(position[0] - x), Math.abs(position[1] - y)) <= 2,
        );
        if (wasReady && isNear && now?.ticks === 0 && now.split) met++;
        known = new Set(marks.map(({ npcId }) => npcId));
        wasReady = now?.dropsIn !== undefined;
      });
    }
    expect(met).toBeGreaterThan(0);
  });

  it(
    'makes a 2:52.8 more often when it is the goal',
    () => {
      const made = (goal: NylocasGoal) =>
        Array.from({ length: 24 }, (_, seed) => playGuideRoom(objTypeLoader, 'melee', seed, undefined, 'melee', goal))
          .map(({ room }) => room.bossTick)
          .filter((tick) => tick !== null && tick <= goalBossTick('252')).length;
      expect(made('252')).toBeGreaterThan(made('255'));
    },
    ROOMS_TIMEOUT_MS,
  );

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
