/** What the Delve 8 Guide expects of his runs and slams, against what he then does. */
import { expect, it, vi } from 'vitest';
import { tileKey } from '../arena';
import { DOOM_BOSS_ID } from '../constants';
import { doomDelveInputs } from '../delveAutoplay';
import { type DoomRun, rocksAfterRun, rocksAfterSlam, runTicks, runToEye } from '../delvePlanner';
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
