/**
 * The Delve 8 Guide's auto mode, on its own hitpoints and supplies to the kill. Every run is seeded, so a failure
 * names a fight to replay.
 */
import { describe, expect, it, vi } from 'vitest';
import { DOOM_VOLATILE_EARTH_NPC_ID } from '../../../npcs/doom/actors';
import type { Coordinate } from '../../../types/simulation';
import { PrayerType, type SimulationState } from '../../../types/simulation';
import { type GuideTarget, nextGuideTarget } from '../../guideClicks';
import { tileKey } from '../arena';
import { DOOM_BOSS_ID, DOOM_FLAT_PROJECTILE, DOOM_STANDARD_PROJECTILE } from '../constants';
import { DOOM_PHASE_JUMPS } from '../controls';
import { doomDelveInputs, nextDelvePrayer } from '../delveAutoplay';
import { doomDelveCues } from '../delveGuide';
import { DOOM_FIXTURE_ITEMS } from '../trace';
import { avoidable, doomOf, newPlayer, play } from './delvePlayer';
import { restoreArenaAfterEach } from './doomTestKit';

vi.setConfig({ testTimeout: 60_000 });
restoreArenaAfterEach();

describe('auto mode', () => {
  it.each([1, 2, 3, 4, 5, 6, 7, 8])('kills him in fight %i on its own hitpoints and supplies', (seed) => {
    const player = newPlayer(seed, false);
    /** Where its mouse waits, and how many clicks it was waiting for. */
    let waitingOn: GuideTarget | null = null;
    let lastClick: GuideTarget | null = null;
    let clicks = 0;
    let foreseen = 0;
    const won = play(player, (state) => {
      for (const input of doomDelveInputs(state, lastClick)) {
        player.send(input);
        if (input.type !== 'click') continue;
        clicks++;
        // The tile of a run is clicked once.
        if (input.target.kind === 'tile' && state.playerIsMoving) expect(input.target).not.toEqual(lastClick);
        lastClick = input.target;
        if (JSON.stringify(input.target) === JSON.stringify(waitingOn)) foreseen++;
      }
      waitingOn = nextGuideTarget(doomDelveCues(state)) ?? waitingOn;
    });
    // Its mouse is there before the click is due, but for what the guide cannot show ahead: larvae, rocks, new plans.
    expect(foreseen / clicks).toBeGreaterThan(0.3);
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

  it("runs Jamzful's circuit: boulders on B and B1, then D1, D2 onto B, and D3 to the side", () => {
    const inRow = {
      3: ([x, y]: Coordinate) => y === 43 && x >= 29 && x <= 33,
      2: ([x, y]: Coordinate) => x === 26 && y >= 45,
      1: ([x, y]: Coordinate) => y === 38 && x >= 19 && x <= 25,
    } as const;
    let marked = 0;
    for (const seed of [31, 32, 33, 34, 35, 36]) {
      const player = newPlayer(seed, false);
      const slams: string[] = [];
      let rocks: readonly Coordinate[] | null = null;
      play(player, (state) => {
        const { visuals } = doomOf(state);
        const { upcoming } = visuals;
        const { currentTick, playerPosition } = state;
        if (slams.length < 3 && upcoming) {
          const { runsLeft } = upcoming;
          // The eye goes by where the player stood as its tick began.
          if (upcoming.nextRunTick === currentTick + 4 && (runsLeft === 1 || runsLeft === 2 || runsLeft === 3)) {
            rocks ??= visuals.rocks;
            if (inRow[runsLeft](playerPosition)) marked++;
          }
          if (upcoming.slamTick === currentTick + 1) {
            const [x, y] = state.npcs.find(({ id }) => id === DOOM_BOSS_ID)?.position ?? [0, 0];
            const parked = visuals.rocks.some(([rx, ry]) => tileKey(rx, ry) === tileKey(x + 2, y + 2));
            slams.push(`${x + 2},${y + 2}${slams.length === 1 && parked ? ' on B' : ''}`);
          }
        }
        for (const input of doomDelveInputs(state)) player.send(input);
      });
      expect(rocks, `fight ${seed}`).toEqual(
        expect.arrayContaining([
          [22, 47],
          [28, 47],
        ]),
      );
      expect(slams, `fight ${seed}`).toEqual(['31,47', '22,47 on B', '22,34']);
    }
    // Acid or a larva can make another tile that draws the same run the better one, but seldom.
    expect(marked).toBeGreaterThanOrEqual(15);
  });

  it.each([1, 2, 3, 4])('prays in fight %i as a player could: against orbs in view, its mouse there first', (seed) => {
    const player = newPlayer(seed, false);
    /** By the tick each orb he fired lands: the cycle it was first drawn on. */
    const drawnAt = new Map<number, number>();
    let waitingOn: PrayerType | null = null;
    let seen = 0;
    let prayed = 0;
    let foreseen = 0;
    play(player, (state) => {
      const { currentTick } = state;
      const { state: doom, visuals } = doomOf(state);
      const { lastAttack } = doom;
      if (lastAttack?.launchTick === currentTick && (lastAttack.name === 'standard' || lastAttack.name === 'dash')) {
        const { startCycles } = lastAttack.name === 'standard' ? DOOM_STANDARD_PROJECTILE : DOOM_FLAT_PROJECTILE;
        drawnAt.set(lastAttack.impactTick, currentTick * 30 + startCycles);
      }
      for (const input of doomDelveInputs(state)) {
        player.send(input);
        if (input.type !== 'protect') continue;
        prayed++;
        if (input.prayer === waitingOn) foreseen++;
        const orb = visuals.upcoming?.orbs.find(({ tick }) => tick > currentTick);
        const drawn = drawnAt.get(orb?.tick ?? -1);
        if (drawn !== undefined) {
          seen++;
          // Half a second of 20 ms cycles.
          expect(currentTick * 30 - drawn).toBeGreaterThanOrEqual(25);
        }
        // None is thrown away on a rock about to switch it off.
        expect(visuals.upcoming?.shatters.filter((tick) => tick > currentTick && tick < (orb?.tick ?? 0))).toEqual([]);
      }
      waitingOn = nextDelvePrayer(state);
    });
    expect(seen).toBeGreaterThan(5);
    expect(foreseen / prayed).toBeGreaterThan(0.95);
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
    expect(prayers([{ style: 'melee', tick: now + 2 }])).toEqual([PrayerType.ProtectMelee]);
    expect(prayers([{ style: 'melee', tick: now + 3 }])).toEqual([]);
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
