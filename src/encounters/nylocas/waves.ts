import { LANE_SPAWNS, type NylocasLane, type NylocasStyle } from '../../npcs/nylocas/constants';
import type { Coordinate } from '../../types/simulation';

/** docs/encounters/nylocas-facts-spec.md, "Waves" and "Wave timing". */

export interface WaveNylo {
  readonly lane: NylocasLane;
  readonly size: 1 | 2;
  /** One style, or the three a flicker goes through. */
  readonly styles: readonly [NylocasStyle] | readonly [NylocasStyle, NylocasStyle, NylocasStyle];
  readonly aggressive: boolean;
  /** Its place in the lane's pair, 0 first, in the order the table lists them. */
  readonly slot: 0 | 1;
}

/**
 * Lanes as `east | south | west`; a lane's pair is joined with `+`. Capitals are bigs, `*` is aggressive, `>`
 * joins a flicker's styles. Pairs run north, south in the east; east, west in the south; south, north in the west.
 */
const WAVE_ROWS = [
  'melee | mage | range*',
  'range | melee* | mage',
  'mage* | range | melee',
  'melee | MAGE | range',
  'mage | melee | RANGE',
  'MELEE | range | mage',
  'melee | mage + RANGE* | -',
  'range | melee | MAGE*',
  'mage | - | melee + RANGE*',
  'range* + RANGE | range + range | range* + range',
  'mage* + mage | mage + mage | MAGE*',
  'melee* + melee | MELEE | melee* + melee',
  'MELEE* | range + melee | mage* + range',
  'RANGE* | mage + range | melee* + mage',
  'mage* + range | MAGE | range* + melee',
  'mage>melee>range | melee>mage>range | range>mage>range',
  'MAGE>MELEE>MAGE | MAGE>MELEE>MAGE | MAGE>MELEE>MAGE',
  'RANGE>MAGE>RANGE | RANGE>MAGE>RANGE | RANGE>MAGE>RANGE*',
  'MAGE>MELEE>MAGE* | MAGE>MELEE>MAGE | MAGE>MELEE>MAGE',
  'MELEE>RANGE>MELEE | MAGE>RANGE>MELEE* | MELEE>RANGE>MELEE',
  'range>melee>range + range>melee>range* | melee>mage>melee + melee>range>melee* | mage>melee>range + mage>range>mage',
  'MAGE>RANGE>MELEE* | range>mage>melee + mage>range>melee | MELEE>RANGE>MELEE',
  'MAGE>RANGE>MELEE | RANGE>MAGE>MELEE* | range>mage>range + mage>range>melee',
  'MELEE* | MAGE* | RANGE>MAGE>MELEE*',
  'MAGE>MELEE>MAGE | RANGE | MELEE*',
  'MAGE | MELEE>MAGE>MELEE | MAGE*',
  'MAGE>MELEE>MAGE | MELEE>MAGE>RANGE* | MAGE',
  'mage>melee>mage + range>mage>melee | melee>range>melee + mage>melee>range | range>melee>mage* + melee>mage>melee',
  'mage>range>melee + range>melee>mage* | MELEE | range>melee>range + melee>range>mage*',
  'MAGE* | melee>range>melee + mage>range>melee | RANGE>MELEE>RANGE',
  'mage>range>mage + range>melee>range | melee>mage>range + mage>melee>range | range>mage>range + melee>range>mage',
] as const;

const LANES: readonly NylocasLane[] = ['east', 'south', 'west'];

function parseNylo(text: string, lane: NylocasLane, slot: 0 | 1): WaveNylo {
  const aggressive = text.endsWith('*');
  const names = text.replace('*', '').split('>');
  return {
    lane,
    slot,
    aggressive,
    size: names[0] === names[0].toUpperCase() ? 2 : 1,
    styles: names.map((name) => name.toLowerCase()) as unknown as WaveNylo['styles'],
  };
}

/** Index 0 is wave 1. */
export const NYLOCAS_WAVES: readonly (readonly WaveNylo[])[] = WAVE_ROWS.map((row) =>
  row
    .split(' | ')
    .flatMap((cell, laneIndex) =>
      cell === '-' ? [] : cell.split(' + ').map((text, slot) => parseNylo(text, LANES[laneIndex], slot as 0 | 1)),
    ),
);

/**
 * Where it spawns; a big's south-west tile. One small alone in its lane comes in on the lane's first tile in an odd wave
 * and on its second in an even one, and 30 E big a tile further back than the other east bigs (read off replays:
 * docs/encounters/nylocas-pathing.md).
 */
export function waveSpawnTile(
  wave: number,
  { lane, slot, size }: Pick<WaveNylo, 'lane' | 'slot' | 'size'>,
): Coordinate {
  const { small, big } = LANE_SPAWNS[lane];
  if (size === 2) return wave === 30 && lane === 'east' ? [big[0] + 1, big[1]] : big;
  const isAlone = NYLOCAS_WAVES[wave - 1].filter((nylo) => nylo.lane === lane).length === 1;
  return small[isAlone && wave % 2 === 0 ? 1 : slot];
}

export const LAST_WAVE = NYLOCAS_WAVES.length;

/** Ticks from each wave to the earliest the next can spawn ("natural stalls"). */
export function naturalGapAfter(wave: number): number {
  if ([5, 20].includes(wave)) return 16;
  if ([7, 9, 17, 19, 22].includes(wave)) return 12;
  if ((wave >= 10 && wave <= 15) || [18, 21, 23, 24, 25, 27].includes(wave)) return 8;
  return 4;
}

/** The tick each wave spawns on when nothing stalls. */
export function unstalledWaveTick(wave: number): number {
  let tick = FIRST_WAVE_TICK;
  for (let earlier = 1; earlier < wave; earlier++) tick += naturalGapAfter(earlier);
  return tick;
}

export const WAVE_CYCLE_TICKS = 4;
export const FIRST_WAVE_TICK = 4;

/** The most Nylocas that may be up for the next wave to spawn is one under this. */
export function capBeforeWave(nextWave: number): number {
  return nextWave > 20 ? 24 : 12;
}

export interface WaveClock {
  /** The last wave spawned; 0 before the first. */
  readonly wave: number;
  /** The next check; null once the last wave has spawned. */
  readonly nextCheckTick: number | null;
  /** Every stall, with the wave it held up and how many Nylocas were up. */
  readonly stalls: readonly { readonly wave: number; readonly tick: number; readonly alive: number }[];
}

export function openWaveClock(startWave: number): WaveClock {
  return { wave: startWave - 1, nextCheckTick: FIRST_WAVE_TICK, stalls: [] };
}

/** One tick of the clock. `spawn` is the wave to add on this tick, if the check passes. */
export function advanceWaveClock(
  clock: WaveClock,
  tick: number,
  alive: number,
): { readonly clock: WaveClock; readonly spawn: number | null } {
  if (clock.nextCheckTick !== tick) return { clock, spawn: null };
  const wave = clock.wave + 1;
  if (alive >= capBeforeWave(wave)) {
    return {
      clock: {
        ...clock,
        nextCheckTick: tick + WAVE_CYCLE_TICKS,
        stalls: [...clock.stalls, { wave, tick, alive }],
      },
      spawn: null,
    };
  }
  return {
    clock: { ...clock, wave, nextCheckTick: wave === LAST_WAVE ? null : tick + naturalGapAfter(wave) },
    spawn: wave,
  };
}

/**
 * The number a split goes by, in Menace's guides and the players' overlay: the next wave to spawn. One that appears on
 * the tick of a spawn is counted by that wave's check, so it takes its number.
 */
export function splitWave(lastSpawned: number): number {
  return Math.min(lastSpawned + 1, LAST_WAVE);
}

/** "13" for one of wave 13, "13s" for a split that counts against it. */
export function nylocasNumber({ wave, split }: { readonly wave: number; readonly split: boolean }): string {
  return split ? `${wave}s` : `${wave}`;
}

/** The boss spawns at the start of the 5th cycle after the last Nylocas is gone. */
export function bossSpawnTick(clearTick: number): number {
  return Math.ceil(clearTick / WAVE_CYCLE_TICKS) * WAVE_CYCLE_TICKS + 4 * WAVE_CYCLE_TICKS;
}

/** 2:52.8, the pace to aim for, and 2:55.2, the least to settle for (docs/encounters/nylocas-trio-method.md). */
const TARGET_BOSS_TICK = 288;
const FLOOR_BOSS_TICK = 292;

/** The boss spawn for the victory screen, against the two paces. */
export function bossSpawnResult(bossTick: number): { label: string; value: string; note: string } {
  const [target, floor] = [roomTime(TARGET_BOSS_TICK), roomTime(FLOOR_BOSS_TICK)];
  const off = (from: number) => `${(((bossTick - from) * 6) / 10).toFixed(1)}s`;
  const note =
    bossTick <= TARGET_BOSS_TICK
      ? `${target} target made`
      : bossTick <= FLOOR_BOSS_TICK
        ? `Goal made, ${off(TARGET_BOSS_TICK)} off the ${target} target`
        : `${floor} goal missed by ${off(FLOOR_BOSS_TICK)}`;
  return { label: 'Boss spawn', value: roomTime(bossTick), note };
}

/** "2:55.2", as the raid's timer and the players' room times give it. */
export function roomTime(tick: number): string {
  const tenths = tick * 6;
  return `${Math.floor(tenths / 600)}:${((tenths % 600) / 10).toFixed(1).padStart(4, '0')}`;
}
