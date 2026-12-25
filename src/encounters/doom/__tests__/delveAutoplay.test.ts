/**
 * The Delve 8 Guide's auto mode, on its own hitpoints and supplies to the kill. Every run is seeded, so a failure
 * names a fight to replay.
 */
import { describe, expect, it, vi } from 'vitest';
import { DOOM_VOLATILE_EARTH_NPC_ID } from '../../../npcs/doom/actors';
import { PrayerType, type SimulationState } from '../../../types/simulation';
import { tileKey } from '../arena';
import { DOOM_BOSS_ID } from '../constants';
import { DOOM_PHASE_JUMPS } from '../controls';
import { doomDelveInputs } from '../delveAutoplay';
import { DOOM_FIXTURE_ITEMS } from '../trace';
import { avoidable, doomOf, newPlayer, play } from './delvePlayer';
import { restoreArenaAfterEach } from './doomTestKit';

vi.setConfig({ testTimeout: 60_000 });
restoreArenaAfterEach();

describe('auto mode', () => {
  it.each([1, 2, 3, 4, 5, 6, 7, 8])('kills him in fight %i on its own hitpoints and supplies', (seed) => {
    const player = newPlayer(seed, false);
    const won = play(player, (state) => {
      for (const input of doomDelveInputs(state)) player.send(input);
    });
    expect(won).toBe(true);
    expect(avoidable(player.hits)).toEqual([]);
    // His orbs are all prayed against, and his tongue, which no prayer stops, is never in reach.
    expect(player.hits.filter(({ source, damage }) => source === 'DoomOfMokhaiotl' && damage > 0)).toEqual([]);
  });

  // A fight whose burrow once had it stepping under him and out again until his charge ran out.
  it.each(DOOM_PHASE_JUMPS)('wins from the $label phase, without stepping to and fro', ({ phase, hp }) => {
    const player = newPlayer(25, false, 'deep');
    const tiles: string[] = [];
    const won = play(player, (state) => {
      tiles.push(String(state.playerPosition));
      if (tiles.length === 47) player.engine.applyAction({ type: 'applyBossHpPreset', hp, phase });
      for (const input of doomDelveInputs(state)) player.send(input);
    });
    expect(won).toBe(true);
    expect(avoidable(player.hits)).toEqual([]);
    const swaps = tiles.filter(
      (tile, at) => at > 2 && tile === tiles[at - 2] && tiles[at - 1] === tiles[at - 3] && tile !== tiles[at - 1],
    );
    expect(swaps.length).toBeLessThanOrEqual(2);
  });

  it('parks him on a rock for most of his slams', () => {
    let slams = 0;
    let parked = 0;
    for (const seed of [31, 32, 33, 34, 35]) {
      const player = newPlayer(seed, false);
      play(player, (state) => {
        const { visuals } = doomOf(state);
        if (visuals.upcoming?.slamTick === state.currentTick + 1) {
          slams++;
          const doom = state.npcs.find(({ id }) => id === DOOM_BOSS_ID);
          const [x, y] = doom?.position ?? [0, 0];
          if (visuals.rocks.some(([rx, ry]) => tileKey(rx, ry) === tileKey(x + 2, y + 2))) parked++;
        }
        for (const input of doomDelveInputs(state)) player.send(input);
      });
    }
    expect(slams).toBeGreaterThanOrEqual(15);
    expect(parked / slams).toBeGreaterThan(0.6);
  });

  it('sends nothing that would undo itself or be called off', () => {
    const player = newPlayer(3, false);
    play(player, (state) => {
      const inputs = doomDelveInputs(state);
      const types = inputs.map(({ type }) => type);
      for (const input of inputs) {
        if (input.type === 'protect') expect(input.prayer).not.toBe(state.activePrayer);
        if (input.type === 'boost') expect(state.boostPrayers).not.toContain(input.prayer);
        player.send(input);
      }
      // Eating, drinking and switching call the attack off, so the click comes after them.
      const click = types.indexOf('click');
      if (click !== -1) expect(click).toBe(types.length - 1);
      if (types.includes('equip')) expect(types).toContain('click');
      if (types.includes('use') && state.attackTarget !== null) expect(types).toContain('click');
    });
  });
});

describe('auto mode, tick by tick', () => {
  it('prays against the next orb to land, not the last thrown', () => {
    const player = newPlayer(1, true);
    const { state } = player;
    const doom = doomOf(state);
    const upcoming = doom.visuals.upcoming;
    if (!upcoming) throw new Error('No timings');
    const prayers = (orbs: { style: 'range' | 'magic' | 'melee'; tick: number }[]) =>
      doomDelveInputs({
        ...state,
        encounter: { ...doom, visuals: { ...doom.visuals, upcoming: { ...upcoming, orbs } } },
      }).flatMap((input) => (input.type === 'protect' ? [input.prayer] : []));
    const now = state.currentTick;
    expect(
      prayers([
        { style: 'magic', tick: now + 1 },
        { style: 'range', tick: now + 2 },
      ]),
    ).toEqual([PrayerType.ProtectMagic]);
    expect(prayers([{ style: 'melee', tick: now + 3 }])).toEqual([PrayerType.ProtectMelee]);
    expect(prayers([])).toEqual([]);
  });

  it('eats when low and restores prayer when it runs down', () => {
    const { state } = newPlayer(1, false);
    const used = (changed: Partial<SimulationState>) =>
      doomDelveInputs({ ...state, ...changed }).flatMap((input) =>
        input.type === 'use' ? [state.inventory[input.inventoryIndex]?.id] : [],
      );
    expect(used({ playerHP: 40 })).toEqual([DOOM_FIXTURE_ITEMS.anglerfish]);
    expect(used({ prayerState: { ...state.prayerState, points: 20 } })).toEqual([DOOM_FIXTURE_ITEMS.superRestore]);
    expect(used({})).toEqual([]);
  });
});

it('publishes the volatile earth it counts on', () => {
  // The guide reads the first wave from the volley; the earth itself says when it began.
  const player = newPlayer(2, false);
  let checked = 0;
  play(player, (state) => {
    const { upcoming } = doomOf(state).visuals;
    const earth = state.npcs.find(({ npcTypeId }) => npcTypeId === DOOM_VOLATILE_EARTH_NPC_ID);
    if (earth?.spawnTick !== undefined && upcoming?.waves.length === 5) {
      expect(upcoming.waves[0]).toBe(earth.spawnTick + 21);
      checked++;
    }
    for (const input of doomDelveInputs(state)) player.send(input);
  });
  expect(checked).toBeGreaterThan(0);
});
