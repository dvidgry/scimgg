import { describe, expect, it } from 'vitest';
import { goalBossTick, type NylocasGoal } from '../goals';
import {
  advanceWaveClock,
  bossSpawnResult,
  bossSpawnTick,
  capBeforeWave,
  NYLOCAS_WAVES,
  nylocasNumber,
  openWaveClock,
  roomTime,
  splitWave,
  type WaveClock,
} from '../waves';

/** The tick each wave spawns on when `alive` says how many are up at each check. */
function spawnTicks(alive: (wave: number, tick: number) => number): { ticks: number[]; clock: WaveClock } {
  const ticks: number[] = [];
  let clock = openWaveClock(1);
  for (let tick = 1; tick <= 400 && clock.nextCheckTick !== null; tick++) {
    const step = advanceWaveClock(clock, tick, alive(clock.wave + 1, tick));
    clock = step.clock;
    if (step.spawn !== null) ticks.push(tick);
  }
  return { ticks, clock };
}

describe('the Nylocas wave clock', () => {
  it('puts the boss 4 cycles after the one the last Nylocas went in, on the raid timer', () => {
    // The two example videos: clear at 271 and 276, and boss at 2:52.8 and 2:55.2.
    expect([271, 272, 273, 276].map((clear) => roomTime(bossSpawnTick(clear)))).toEqual([
      '2:52.8',
      '2:52.8',
      '2:55.2',
      '2:55.2',
    ]);
    expect(roomTime(300)).toBe('3:00.0');
  });

  it('numbers a split after the next wave to spawn', () => {
    expect([5, 7, 30, 31].map(splitWave)).toEqual([6, 8, 31, 31]);
    expect(nylocasNumber({ wave: 8, split: true })).toBe('8s');
    expect(nylocasNumber({ wave: 8, split: false })).toBe('8');
  });

  it('spawns 31 waves of up to three lanes', () => {
    expect(NYLOCAS_WAVES).toHaveLength(31);
    const { ticks, clock } = spawnTicks(() => 0);
    expect(ticks).toHaveLength(31);
    expect(clock.stalls).toEqual([]);
  });

  it('caps the room at 12 up to wave 20 and 24 from wave 21', () => {
    expect([1, 20, 21, 31].map(capBeforeWave)).toEqual([12, 12, 24, 24]);
  });

  it('holds a wave four ticks at a time while the room is at its cap, and counts each', () => {
    const free = spawnTicks(() => 0).ticks;
    const held = spawnTicks((wave, tick) => (wave === 5 && tick < free[4] + 8 ? 12 : 11));
    expect(held.ticks.slice(0, 4)).toEqual(free.slice(0, 4));
    expect(held.ticks[4]).toBe(free[4] + 8);
    expect(held.clock.stalls.map(({ wave, alive }) => [wave, alive])).toEqual([
      [5, 12],
      [5, 12],
    ]);
  });

  it('sets a boss spawn against the goal the room was played for', () => {
    const notes = (goal: NylocasGoal) =>
      [284, 288, 292, 296].map((tick) => bossSpawnResult(tick, goalBossTick(goal)).note);
    expect(bossSpawnResult(288, 292).value).toBe('2:52.8');
    expect(notes('255')).toEqual([
      '2:55.2 goal made, 4.8s to spare',
      '2:55.2 goal made, 2.4s to spare',
      '2:55.2 goal made',
      '2:55.2 goal missed by 2.4s',
    ]);
    expect(notes('252').slice(1, 3)).toEqual(['2:52.8 goal made', '2:52.8 goal missed by 2.4s']);
    expect(notes('max').slice(0, 2)).toEqual(['2:50.4 goal made', '2:50.4 goal missed by 2.4s']);
  });
});
