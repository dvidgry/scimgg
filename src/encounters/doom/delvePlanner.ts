import { canMoveInDirection, findPath } from '../../core/pathfinder';
import type { Coordinate } from '../../types/simulation';
import { DOOM_FLOOR_TILES, isCoveredByRock, isDoomFloor, tileKey } from './arena';
import { DOOM_FLOOR, DOOM_SIZE, DOOM_SLAM_RADIUS } from './constants';

/**
 * The arithmetic behind the Delve 8 Guide (`delveGuide.ts`): where a burrowed run ends for a player on a given
 * tile, which tile parks him on a rock, and the cheapest way to move through the hazards ahead. Pure: it reads the
 * arena's collision and what it is given.
 */

const SIDE = DOOM_FLOOR.maxX - DOOM_FLOOR.minX + 1;
const TILE_COUNT = SIDE * SIDE;
const indexOf = ([x, y]: Readonly<Coordinate>): number => (x - DOOM_FLOOR.minX) * SIDE + (y - DOOM_FLOOR.minY);
/** Every tile and its key by index: the searches below ask for them by the thousand. */
const TILES: readonly Coordinate[] = Array.from({ length: TILE_COUNT }, (_, index) => [
  DOOM_FLOOR.minX + Math.floor(index / SIDE),
  DOOM_FLOOR.minY + (index % SIDE),
]);
const KEYS: readonly string[] = TILES.map(([x, y]) => tileKey(x, y));

const indexDistance = (a: number, b: number): number =>
  Math.max(Math.abs(Math.floor(a / SIDE) - Math.floor(b / SIDE)), Math.abs((a % SIDE) - (b % SIDE)));

export const sameTile = (a: Readonly<Coordinate>, b: Readonly<Coordinate>): boolean => a[0] === b[0] && a[1] === b[1];
export const tileDistance = (a: Readonly<Coordinate>, b: Readonly<Coordinate>): number =>
  Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]));
/** How far a tile is from his 5 by 5, by its south-west tile: 0 under him, 1 beside him. */
export const distanceToDoom = ([x, y]: Readonly<Coordinate>, [bx, by]: Readonly<Coordinate>): number =>
  Math.max(bx - x, x - (bx + DOOM_SIZE - 1), by - y, y - (by + DOOM_SIZE - 1), 0);
export const isUnderDoom = (tile: Readonly<Coordinate>, corner: Readonly<Coordinate>): boolean =>
  distanceToDoom(tile, corner) === 0;

// --- The burrowed run ----------------------------------------------------------------------------------

const RUN_OVERSHOOT_TILES = 4;
const RUN_SPEED = 8;
const HALF = 2;

export interface DoomRun {
  /** His south-west tile after each tile of the run; empty when a wall holds him where he is. */
  readonly path: readonly Coordinate[];
  /** The tile his centre stops on. */
  readonly centre: Coordinate;
}

/** The run a player on `player` draws, with his south-west tile on `corner`: four tiles past them, or to the wall. */
export function runDrawnBy(corner: Readonly<Coordinate>, player: Readonly<Coordinate>): DoomRun {
  const cx = corner[0] + HALF;
  const cy = corner[1] + HALF;
  const dx = player[0] - cx;
  const dy = player[1] - cy;
  const angle = dx === 0 && dy === 0 ? -2 : Math.round(Math.atan2(dy, dx) / (Math.PI / 4));
  const step: Coordinate = [
    Math.sign(Math.round(Math.cos((angle * Math.PI) / 4))),
    Math.sign(Math.round(Math.sin((angle * Math.PI) / 4))),
  ];
  const reach = Math.max(
    step[0] === 0 ? 0 : Math.abs(dx + step[0] * RUN_OVERSHOOT_TILES),
    step[1] === 0 ? 0 : Math.abs(dy + step[1] * RUN_OVERSHOOT_TILES),
  );
  return runAlong(corner, step, reach);
}

/** The run whose eye is already out: straight to it. */
export function runToEye(corner: Readonly<Coordinate>, eye: Readonly<Coordinate>): DoomRun {
  const dx = eye[0] - (corner[0] + HALF);
  const dy = eye[1] - (corner[1] + HALF);
  return runAlong(corner, [Math.sign(dx), Math.sign(dy)], Math.max(Math.abs(dx), Math.abs(dy)));
}

function runAlong(corner: Readonly<Coordinate>, step: Coordinate, reach: number): DoomRun {
  const path: Coordinate[] = [];
  let [x, y] = corner;
  for (let moved = 0; moved < reach; moved++) {
    const next: Coordinate = [x + step[0], y + step[1]];
    if (
      next[0] < DOOM_FLOOR.minX ||
      next[1] < DOOM_FLOOR.minY ||
      next[0] + DOOM_SIZE - 1 > DOOM_FLOOR.maxX ||
      next[1] + DOOM_SIZE - 1 > DOOM_FLOOR.maxY
    )
      break;
    path.push(next);
    [x, y] = next;
  }
  return { path, centre: [x + HALF, y + HALF] };
}

/** Ticks from the tick a run starts to its last step. */
export const runTicks = (run: DoomRun): number => Math.max(0, Math.ceil(run.path.length / RUN_SPEED) - 1);
/** His south-west tiles on the run's `tick`th tick, counted from 0. */
export const runStepsOn = (run: DoomRun, tick: number): readonly Coordinate[] =>
  run.path.slice(tick * RUN_SPEED, (tick + 1) * RUN_SPEED);

/** The rocks a run leaves: it breaks those under him where each of its ticks ends, but not the one it stops on. */
export function rocksAfterRun(run: DoomRun, rocks: ReadonlySet<string>): Set<string> {
  const left = new Set(rocks);
  const kept = tileKey(run.centre[0], run.centre[1]);
  for (let tick = 0; tick <= runTicks(run); tick++) {
    const corner = runStepsOn(run, tick).at(-1);
    if (!corner) continue;
    for (let x = corner[0]; x < corner[0] + DOOM_SIZE; x++)
      for (let y = corner[1]; y < corner[1] + DOOM_SIZE; y++) if (tileKey(x, y) !== kept) left.delete(tileKey(x, y));
  }
  return left;
}

/** The rocks a slam from `centre` leaves: all but one if he is parked on it, else those another rock covers. */
export function rocksAfterSlam(centre: Readonly<Coordinate>, rocks: ReadonlySet<string>): Set<string> {
  const left = new Set(rocks);
  if (left.delete(tileKey(centre[0], centre[1]))) return left;
  for (const key of rocks) {
    const rock = key.split(',').map(Number) as Coordinate;
    if (tileDistance(rock, centre) <= DOOM_SLAM_RADIUS && !isCoveredByRock([...centre], rock, rocks)) left.delete(key);
  }
  return left;
}

export interface Lure {
  /** Where to stand as he picks his run. */
  readonly tile: Coordinate;
  /** The run ends with his centre on a rock, which stops its slam. */
  readonly parks: boolean;
}

interface LureSearch {
  readonly corner: Readonly<Coordinate>;
  readonly from: Readonly<Coordinate>;
  readonly rocks: ReadonlySet<string>;
  readonly avoid: ReadonlySet<string>;
  /** Ticks of movement there are to reach the tile. */
  readonly ticks: number;
  /** Burrowed runs still to come, this one included. */
  readonly runsLeft: number;
}

const PARKED = 100;
const COVERED = 60;
/** How far from the lure cover may be: comfortably run to before the slam. */
const COVER_REACH = 14;
/** The runs after a choice are followed for this many: the nearest that park him, and the likeliest others. */
const FOLLOWED_PARKING = 6;
const FOLLOWED = 3;

interface RunGroup {
  readonly run: DoomRun;
  readonly tiles: readonly Coordinate[];
}
/** The floor by the run each tile draws, for each tile he can stand on. Nothing here changes. */
const runGroups = new Map<string, readonly RunGroup[]>();
function groupsFrom(corner: Readonly<Coordinate>): readonly RunGroup[] {
  const cornerKey = tileKey(corner[0], corner[1]);
  const known = runGroups.get(cornerKey);
  if (known) return known;
  const groups = new Map<string, { run: DoomRun; tiles: Coordinate[] }>();
  for (const [x, y] of DOOM_FLOOR_TILES) {
    const run = runDrawnBy(corner, [x, y]);
    const end = tileKey(run.centre[0], run.centre[1]);
    const group = groups.get(end);
    if (group) group.tiles.push([x, y]);
    else groups.set(end, { run, tiles: [[x, y]] });
  }
  const found = [...groups.values()];
  runGroups.set(cornerKey, found);
  return found;
}

/**
 * Where to stand as he picks his run. Best is a tile whose run ends with his centre on a rock ("Rockblock"): that
 * slam hits nobody and breaks one rock. Otherwise a run that leaves a rock to hide behind. Runs after this one count
 * too, so a rock worth parking on later is not spent now. Among tiles that draw the same run, the nearest.
 */
export function chooseLure(search: LureSearch): Lure | null {
  return bestLure(search)?.lure ?? null;
}

function bestLure(search: LureSearch): { readonly lure: Lure; readonly value: number } | null {
  const { corner, from, rocks, avoid, ticks, runsLeft } = search;
  const parking: { tile: Coordinate; run: DoomRun; value: number }[] = [];
  const others: { tile: Coordinate; run: DoomRun; value: number }[] = [];
  for (const { run, tiles } of groupsFrom(corner)) {
    let nearest: Coordinate | null = null;
    let walk = Number.POSITIVE_INFINITY;
    for (const tile of tiles) {
      const steps = tileDistance(tile, from);
      if (steps > ticks * 2 || steps >= walk) continue;
      const key = KEYS[indexOf(tile)];
      if (rocks.has(key)) continue;
      // Under him or beside him the way out of the lane is long; acid is only for want of better.
      const cost = steps + (avoid.has(key) ? 3 : 0) + (distanceToDoom(tile, corner) < 2 ? 4 : 0);
      if (cost >= walk) continue;
      walk = cost;
      nearest = tile;
    }
    if (!nearest) continue;
    const parks = rocks.has(KEYS[indexOf(run.centre)]);
    (parks ? parking : others).push({ tile: nearest, run, value: (parks ? PARKED : 0) - walk * 0.6 });
  }
  const byValue = (a: { value: number }, b: { value: number }) => b.value - a.value;
  parking.sort(byValue);
  const [first] = parking;
  if (first && runsLeft <= 1) return { lure: { tile: first.tile, parks: true }, value: first.value };

  // Cover is dear to look for, so the nearest runs are asked first, and only as many as are wanted.
  others.sort(byValue);
  const covered: typeof others = [];
  for (const option of others) {
    if (covered.length >= (runsLeft <= 1 ? 1 : FOLLOWED)) break;
    if (coverNear(option.tile, option.run, rocksAfterRun(option.run, rocks)))
      covered.push({ ...option, value: option.value + COVERED });
  }
  const options = [...parking.slice(0, FOLLOWED_PARKING), ...covered];
  if (options.length === 0 && others[0]) options.push(others[0]);

  let best: { lure: Lure; value: number } | null = null;
  for (const { tile, run, value } of options) {
    let total = value;
    if (runsLeft > 1) {
      const left = rocksAfterSlam(run.centre, rocksAfterRun(run, rocks));
      const next = bestLure({
        corner: [run.centre[0] - HALF, run.centre[1] - HALF],
        from: tile,
        rocks: left,
        avoid,
        // From one eye to the next he runs, slams and waits: time to cross the arena.
        ticks: SIDE,
        runsLeft: runsLeft - 1,
      });
      total += left.size * 1.5 + (next?.value ?? 0);
    }
    if (!best || total > best.value)
      best = { lure: { tile, parks: rocks.has(KEYS[indexOf(run.centre)]) }, value: total };
  }
  return best;
}

function coverNear(from: Readonly<Coordinate>, run: DoomRun, rocks: ReadonlySet<string>): boolean {
  // The tiles behind each rock, straight out from him: cheaper than asking about every tile of the floor.
  const [cx, cy] = run.centre;
  for (const key of rocks) {
    const [x, y] = key.split(',').map(Number);
    const reach = Math.max(Math.abs(x - cx), Math.abs(y - cy));
    if (reach === 0) continue;
    const behind: Coordinate = [
      Math.round(cx + ((x - cx) * (reach + 1)) / reach),
      Math.round(cy + ((y - cy) * (reach + 1)) / reach),
    ];
    if (tileDistance(behind, from) > COVER_REACH || !isDoomFloor(behind[0], behind[1])) continue;
    if (!rocks.has(tileKey(behind[0], behind[1])) && isCoveredByRock([cx, cy], behind, rocks)) return true;
  }
  return false;
}

// --- Moving through the hazards ahead ------------------------------------------------------------------

export interface MoveProblem {
  readonly from: Coordinate;
  /** The tick on screen; the first move is made on the one after it. */
  readonly tick: number;
  readonly ticks: number;
  readonly stepsPerTick: number;
  readonly blocked: ReadonlySet<string>;
  /** What it costs to end `tick` on a tile. */
  readonly cost: (tile: Coordinate, tick: number, key?: string) => number;
  /** Shockwaves, with the earthen shield's cover: under it on either of the two ticks before one is enough. */
  readonly cover?: {
    readonly under: (tile: Coordinate, tick: number) => boolean;
    readonly waves: ReadonlySet<number>;
    readonly waveCost: number;
  };
}

export interface MovePlan {
  /** Where each tick is ended, from the one on screen. */
  readonly tiles: readonly Coordinate[];
  readonly cost: number;
}

const MOVE_COST = 1;
/** Moving later costs a touch more: a click due anyway is asked for with time to spare. */
const LATE_MOVE_COST = 0.02;
const STEP_COST = 0.05;

/** The cheapest way through the ticks ahead, staying put unless moving pays. */
export function planMoves(problem: MoveProblem): MovePlan {
  const { from, tick, ticks, stepsPerTick, cost, cover } = problem;
  const reachable = reachFrom(problem.blocked, stepsPerTick);
  const states = TILE_COUNT * 2;
  let best = new Float64Array(states).fill(Number.POSITIVE_INFINITY);
  const cameFrom: Int32Array[] = [];
  const covered = cover?.under(from, tick) ? 1 : 0;
  best[indexOf(from) * 2 + covered] = 0;
  let live = [indexOf(from) * 2 + covered];

  for (let ahead = 1; ahead <= ticks; ahead++) {
    const onTick = tick + ahead;
    const next = new Float64Array(states).fill(Number.POSITIVE_INFINITY);
    const back = new Int32Array(states).fill(-1);
    const tileCosts = new Float64Array(TILE_COUNT).fill(-1);
    const under = new Uint8Array(TILE_COUNT);
    const reached: number[] = [];
    const waveNext = cover?.waves.has(onTick + 1) ?? false;
    for (const state of live) {
      const index = state >> 1;
      for (const to of reachable(index)) {
        if (tileCosts[to] < 0) {
          const tile = TILES[to];
          tileCosts[to] = cost(tile, onTick, KEYS[to]);
          under[to] = cover?.under(tile, onTick) ? 1 : 0;
        }
        const moves = to === index ? 0 : MOVE_COST + LATE_MOVE_COST * ahead + STEP_COST * indexDistance(index, to);
        const hit = waveNext && under[to] === 0 && (state & 1) === 0 ? (cover?.waveCost ?? 0) : 0;
        const total = best[state] + tileCosts[to] + moves + hit;
        const reachedState = to * 2 + under[to];
        if (total < next[reachedState] - 1e-9) {
          if (back[reachedState] === -1) reached.push(reachedState);
          next[reachedState] = total;
          back[reachedState] = state;
        }
      }
    }
    cameFrom.push(back);
    best = next;
    live = reached;
  }

  let end = live[0];
  for (const state of live) if (best[state] < best[end]) end = state;
  const total = best[end];
  const tiles: Coordinate[] = [];
  for (let ahead = cameFrom.length - 1; ahead >= 0; ahead--) {
    tiles.unshift(TILES[end >> 1]);
    end = cameFrom[ahead][end];
  }
  return { tiles: [from, ...tiles], cost: total };
}

function reachFrom(blocked: ReadonlySet<string>, steps: number): (index: number) => readonly number[] {
  const known = new Map<number, readonly number[]>();
  const besides = new Map<number, readonly number[]>();
  const beside = (index: number): readonly number[] => {
    let tiles = besides.get(index);
    if (!tiles) {
      const [x, y] = TILES[index];
      const found: number[] = [];
      for (let dx = -1; dx <= 1; dx++)
        for (let dy = -1; dy <= 1; dy++) {
          if (dx === 0 && dy === 0) continue;
          if (!isDoomFloor(x + dx, y + dy) || blocked.has(tileKey(x + dx, y + dy))) continue;
          if (canMoveInDirection(x, y, x + dx, y + dy)) found.push(indexOf([x + dx, y + dy]));
        }
      tiles = found;
      besides.set(index, tiles);
    }
    return tiles;
  };
  return (index) => {
    let reach = known.get(index);
    if (!reach) {
      const tiles = new Set([index]);
      let edge = [index];
      for (let step = 0; step < steps; step++) {
        const further: number[] = [];
        for (const tile of edge)
          for (const near of beside(tile)) {
            if (tiles.has(near)) continue;
            tiles.add(near);
            further.push(near);
          }
        edge = further;
      }
      reach = [...tiles];
      known.set(index, reach);
    }
    return reach;
  };
}

/** Where one click on `to` has a player end each tick, by the game's own route. */
export function walkTiles(from: Coordinate, to: Coordinate, stepsPerTick: number): Coordinate[] {
  const path = findPath(from, to);
  const tiles: Coordinate[] = [];
  for (let step = stepsPerTick; ; step += stepsPerTick) {
    const tile = path[Math.min(step, path.length) - 1];
    if (!tile) return tiles;
    tiles.push([tile[0], tile[1]]);
    if (step >= path.length) return tiles;
  }
}
