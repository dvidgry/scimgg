import { getArenaConfig } from '../../core/constants';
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
  /** On Jamzful's circuit: the name the Deep Delve tiles give the lure, and all the tiles that carry it. */
  readonly mark?: string;
  readonly marked?: readonly Coordinate[];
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

// --- Jamzful's circuit -----------------------------------------------------------------------------------

/**
 * The circuit of Jamzful's Doom guide, on the tiles of the Deep Delve pack: his two boulders are taken on B and B1;
 * from the middle D1 draws him north, where B1 is the cover; D2 draws him onto B; D3 or the tiles short of it bring
 * him back. Sources and what was read off the clips: docs/encounters/doom-delve-8-method.md.
 */
export const DELVE_B: Coordinate = [22, 47];
export const DELVE_B1: Coordinate = [28, 47];
const BEHIND_B1: Coordinate = [27, 47];
export const DELVE_D1: readonly Coordinate[] = [29, 30, 31, 32, 33].map((x) => [x, 43]);
export const DELVE_D2: readonly Coordinate[] = [45, 46, 47, 48, 49].map((y) => [26, y]);
export const DELVE_D3: readonly Coordinate[] = [19, 20, 21, 22, 23, 24, 25].map((x) => [x, 38]);
const TO_MIDDLE: readonly Coordinate[] = [
  [25, 40],
  [25, 41],
  [25, 42],
  [26, 43],
  [27, 43],
];

/** Whether a run from here to D1 starts the circuit. */
export function startsCircuit(corner: Readonly<Coordinate>): boolean {
  const { centre } = runDrawnBy(corner, DELVE_D1[2]);
  return corner[1] + HALF < DELVE_D1[2][1] && centre[1] === DELVE_B[1] && centre[0] > DELVE_B1[0] + HALF - 1;
}

/** The circuit's tile for this run, or null where he or the rocks are not where it needs them. */
export function circuitLure({ corner, from, rocks, avoid, ticks, runsLeft }: LureSearch): Lure | null {
  const b = tileKey(DELVE_B[0], DELVE_B[1]);
  const b1 = tileKey(DELVE_B1[0], DELVE_B1[1]);
  const pick = (tiles: readonly Coordinate[], mark: string, fits: (run: DoomRun, tile: Coordinate) => boolean) => {
    const costOf = (tile: Coordinate) => tileDistance(tile, from) + (avoid.has(tileKey(tile[0], tile[1])) ? 3 : 0);
    const marked = tiles.filter((at) => fits(runDrawnBy(corner, at), at));
    if (marked.length === 0) return null;
    const { centre } = runDrawnBy(corner, marked[0]);
    // Too late for the marked tiles, another that draws the same run keeps the circuit going.
    const same = groupsFrom(corner).find(({ run }) => sameTile(run.centre, centre))?.tiles ?? [];
    for (const choice of [marked, same]) {
      const [tile] = choice
        .filter((at) => !rocks.has(tileKey(at[0], at[1])) && tileDistance(at, from) <= ticks * 2)
        .sort((one, other) => costOf(one) - costOf(other));
      if (tile) return { tile, mark, marked, parks: rocks.has(KEYS[indexOf(centre)]) };
    }
    return null;
  };
  if (runsLeft === 3) {
    if (!startsCircuit(corner)) return null;
    return pick(DELVE_D1, 'D1', (run) => {
      const left = rocksAfterRun(run, rocks);
      return left.has(b) && left.has(b1) && isCoveredByRock([...run.centre], BEHIND_B1, left);
    });
  }
  if (runsLeft === 2) return pick(DELVE_D2, 'D2', (run) => rocks.has(b) && sameTile(run.centre, DELVE_B));
  if (!sameTile([corner[0] + HALF, corner[1] + HALF], DELVE_B)) return null;
  const safe = (run: DoomRun, tile: Coordinate) =>
    rocks.has(KEYS[indexOf(run.centre)]) || coverNear(tile, run, rocksAfterRun(run, rocks));
  return pick(DELVE_D3, 'D3', safe) ?? pick(TO_MIDDLE, 'Middle', safe);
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
  const start = indexOf(from);
  const waveCost = cover?.waveCost ?? 0;
  const startCovered = cover?.under(from, tick) ? 1 : 0;
  // No cost is negative, so whatever costs more than standing still is never part of the answer.
  let bound = 1e-9;
  for (let ahead = 1, covered = startCovered; ahead <= ticks; ahead++) {
    const under = cover?.under(from, tick + ahead) ? 1 : 0;
    bound += cost(from, tick + ahead, KEYS[start]);
    if (cover?.waves.has(tick + ahead + 1) && under === 0 && covered === 0) bound += waveCost;
    covered = under;
  }

  // A state is a tile and whether the shield covered it as the tick before ended.
  const states = TILE_COUNT * 2;
  let best = new Float64Array(states);
  const cameFrom: Int32Array[] = [];
  let live = [start * 2 + startCovered];
  for (let ahead = 1; ahead <= ticks; ahead++) {
    const onTick = tick + ahead;
    const next = new Float64Array(states).fill(Number.POSITIVE_INFINITY);
    const back = new Int32Array(states).fill(-1);
    const tileCosts = new Float64Array(TILE_COUNT).fill(-1);
    const under = new Uint8Array(TILE_COUNT);
    const reached: number[] = [];
    const waveNext = cover?.waves.has(onTick + 1) ?? false;
    const moveCost = MOVE_COST + LATE_MOVE_COST * ahead;
    for (const state of live) {
      const index = state >> 1;
      const soFar = best[state];
      const { tiles, steps } = reachable(index);
      for (let near = 0; near < tiles.length; near++) {
        const to = tiles[near];
        const moved = soFar + (steps[near] === 0 ? 0 : moveCost + STEP_COST * steps[near]);
        if (moved > bound) continue;
        if (tileCosts[to] < 0) {
          tileCosts[to] = cost(TILES[to], onTick, KEYS[to]);
          under[to] = cover?.under(TILES[to], onTick) ? 1 : 0;
        }
        const total = moved + tileCosts[to] + (waveNext && under[to] === 0 && (state & 1) === 0 ? waveCost : 0);
        const reachedState = to * 2 + under[to];
        if (total > bound || total >= next[reachedState] - 1e-9) continue;
        if (back[reachedState] === -1) reached.push(reachedState);
        next[reachedState] = total;
        back[reachedState] = state;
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

/** Steps to walk to each tile around the rocks; a tile that cannot be reached has none. */
export function stepsFrom(from: Readonly<Coordinate>, blocked: ReadonlySet<string>): (tile: Coordinate) => number {
  const beside = reachFrom(blocked, 1);
  const steps = new Map([[indexOf(from), 0]]);
  // A map is walked in the order it is filled, so this is a breadth-first search.
  for (const [index, taken] of steps) {
    for (const next of beside(index).tiles) if (!steps.has(next)) steps.set(next, taken + 1);
  }
  return (tile) => (isDoomFloor(tile[0], tile[1]) ? steps.get(indexOf(tile)) : undefined) ?? Number.POSITIVE_INFINITY;
}

interface Reach {
  readonly tiles: readonly number[];
  /** How far each of them is, 0 for standing still. */
  readonly steps: readonly number[];
}
type Reachable = (index: number) => Reach;

/** The last few floors searched: one changes only as a rock lands or goes, and most ticks ask about the same. */
const floors: { readonly arena: object; readonly key: string; readonly reachable: Reachable }[] = [];
const FLOORS_KEPT = 4;

/** The tiles `steps` away or nearer, around the rocks. */
function reachFrom(blocked: ReadonlySet<string>, steps: number): Reachable {
  const arena = getArenaConfig();
  const key = `${steps}|${[...blocked].join(' ')}`;
  const kept = floors.find((floor) => floor.arena === arena && floor.key === key);
  if (kept) return kept.reachable;

  const known = new Map<number, Reach>();
  const beside = (index: number): number[] => {
    const [x, y] = TILES[index];
    const found: number[] = [];
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++) {
        if (dx === 0 && dy === 0) continue;
        if (!isDoomFloor(x + dx, y + dy) || blocked.has(tileKey(x + dx, y + dy))) continue;
        if (canMoveInDirection(x, y, x + dx, y + dy)) found.push(indexOf([x + dx, y + dy]));
      }
    return found;
  };
  const besides = new Map<number, number[]>();
  const reachable: Reachable = (index) => {
    let reach = known.get(index);
    if (!reach) {
      const found = new Map([[index, 0]]);
      for (const [tile, taken] of found) {
        if (taken === steps) break;
        let near = besides.get(tile);
        if (!near) {
          near = beside(tile);
          besides.set(tile, near);
        }
        for (const to of near) if (!found.has(to)) found.set(to, taken + 1);
      }
      const tiles = [...found.keys()];
      // By straight distance: a turn round a corner is no dearer than the diagonal it stands for.
      reach = { tiles, steps: tiles.map((tile) => tileDistance(TILES[index], TILES[tile])) };
      known.set(index, reach);
    }
    return reach;
  };
  floors.unshift({ arena, key, reachable });
  floors.length = Math.min(floors.length, FLOORS_KEPT);
  return reachable;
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
