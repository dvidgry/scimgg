/** What the Delve 8 Guide expects of his runs and slams, against what he then does. */
import { describe, expect, it, vi } from 'vitest';
import { tileKey } from '../arena';
import { DOOM_BOSS_ID } from '../constants';
import { doomDelveInputs } from '../delveAutoplay';
import { circuitLure, type DoomRun, rocksAfterRun, rocksAfterSlam, runTicks, runToEye } from '../delvePlanner';
import { doomOf, newPlayer, play } from './delvePlayer';
import { restoreArenaAfterEach } from './doomTestKit';

vi.setConfig({ testTimeout: 60_000 });
restoreArenaAfterEach();

it('knows where a run will end from its eye, when he slams, and which rocks are left', () => {
  let runs = 0;
  let broken = 0;
  for (const seed of [1, 2, 3, 4]) {
    const player = newPlayer(seed, true);
    let expected: { readonly run: DoomRun; readonly slamTick: number; readonly rocks: ReadonlySet<string> } | null =
      null;
    play(player, (state) => {
      const { visuals } = doomOf(state);
      const rocks = new Set(visuals.rocks.map(([x, y]) => tileKey(x, y)));
      const falling = (visuals.upcoming?.fallingRocks ?? []).map(([x, y]) => tileKey(x, y));
      const corner = state.npcs.find(({ id }) => id === DOOM_BOSS_ID)?.position ?? [0, 0];
      const { nextRunTick, slamTick } = visuals.upcoming ?? {};
      if (visuals.eye && nextRunTick) {
        const run = runToEye(corner, visuals.eye);
        expected = {
          run,
          slamTick: nextRunTick + runTicks(run) + 7,
          rocks: rocksAfterRun(run, new Set([...rocks, ...falling])),
        };
      } else if (expected && slamTick) {
        expect(slamTick).toBe(expected.slamTick);
      }
      // The rocks a slam breaks go on the tick after it.
      if (expected && state.currentTick === expected.slamTick + 1) {
        const { run } = expected;
        expect([corner[0] + 2, corner[1] + 2]).toEqual([...run.centre]);
        const left = rocksAfterSlam(run.centre, expected.rocks);
        expect([...rocks].sort()).toEqual([...left].sort());
        if (left.size < expected.rocks.size) broken++;
        runs++;
        expected = null;
      }
      for (const input of doomDelveInputs(state)) player.send(input);
    });
  }
  expect(runs).toBeGreaterThanOrEqual(12);
  expect(broken).toBeGreaterThan(0);
});

describe("Jamzful's circuit", () => {
  const search = {
    corner: [29, 35],
    from: [29, 44],
    rocks: new Set(['22,47', '28,47']),
    avoid: new Set<string>(),
    ticks: 4,
    runsLeft: 3,
  } as const;

  it('starts only with a rock on B and on B1', () => {
    expect(circuitLure(search)).toMatchObject({ mark: 'D1', tile: [29, 43], parks: false });
    expect(circuitLure({ ...search, rocks: new Set(['22,47']) })).toBeNull();
    expect(circuitLure({ ...search, rocks: new Set(['28,47']) })).toBeNull();
  });

  it('goes on from a tile that draws the same run when the marked ones are out of reach', () => {
    expect(circuitLure({ ...search, from: [27, 47], ticks: 0 })).toMatchObject({ mark: 'D1', tile: [27, 47] });
  });

  it('leaves the third run to the general choice where D3 has no cover', () => {
    const third = { ...search, corner: [20, 45], from: [24, 40], runsLeft: 1 } as const;
    expect(circuitLure({ ...third, rocks: new Set() })).toBeNull();
    expect(circuitLure({ ...third, rocks: new Set(['25,37']) })).toMatchObject({ mark: 'D3' });
  });
});
