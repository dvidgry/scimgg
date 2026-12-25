import { isGreatOlmSnapshot } from '../../core/encounters/snapshot';
import { findPath } from '../../core/pathfinder';
import { OLM_LEFT_CLAW_ACTOR_ID } from '../../npcs/olm/constants';
import type { Coordinate, SimulationState } from '../../types/simulation';
import {
  isOlmMainFloorTile,
  lateralOffset,
  OLM_ARENA_RECT,
  OLM_CYCLE_STEP,
  type OlmCycleStep,
  type OlmSide,
} from './constants';
import { CYCLE_COST, type CycleMove, CyclePlanner, type CycleState, columnOf, headAfter } from './cyclePlanner';
import type { GreatOlmPublicState } from './snapshot';

/**
 * The Olm Scythe Guide plugin: which tile to click, or when to click the Melee Hand, to play the scythe's
 * 3:1 on it (docs/encounters/olm-scythe-method.md) from wherever the fight stands.
 *
 * It plans afresh from each displayed state. The way round his cycle is the {@link CyclePlanner}'s; over it,
 * a short search finds a way through whatever is on the floor. So there is no script to fall off: after a
 * special, a late click or a wrong turn, the next click shown is already the way back.
 */
export type OlmGuideTarget =
  | { readonly kind: 'tile'; readonly tile: Coordinate }
  | { readonly kind: 'npc'; readonly npcId: string };

export interface OlmGuideCue {
  readonly target: OlmGuideTarget;
  /** Ticks to wait before the click: 0 is to click while this tick shows, for the next one to act on. */
  readonly ticks: number;
}

export interface OlmGuidePlan {
  /** The next clicks, the first due first; empty when there is none in the ticks ahead. */
  readonly cues: readonly OlmGuideCue[];
  /** Null in the loop, with nothing gone wrong. */
  readonly fix: OlmCycleFix | null;
}

/** How to get back into his cycle, in the player's words. */
export interface OlmCycleFix {
  /** What they can see that tells them where he is in it. */
  readonly seen: readonly string[];
  /** What to do about his next step, and why. */
  readonly now: string;
  /** Ticks until they are back, or 0 if they never left. */
  readonly back: number;
}

export const SCYTHES: readonly number[] = [22325, 25736, 25739];
const SCYTHE_SPEED = 5;
/** Rows of the method, by how far they are from the center row toward the Melee Hand. */
const STOPS: ReadonlyMap<number, number> = new Map([
  // Out of sight when he faces right, and out of sight when he faces the middle.
  [-1, 0],
  [6, 0],
  [3, 0.2],
  // Safe from a Flame Wall: beside the hand on the west wall, a step past it on the east.
  [7, 0.3],
  [9, 0.3],
]);
const OTHER_STOP_COST = 0.6;
/** Rows beside the Melee Hand, the same way. */
const HAND_ROWS = [3, 7] as const;

/** How far ahead to look for the next click. */
const CUE_TICKS = 16;
const MAX_CUES = 3;
/** Once round his cycle, in which the method takes one attack and no special. */
const LOOP_TICKS = 16;
/** No hazard on the floor is worth planning further around: the ones after it are not out yet. */
const MAX_HAZARD_TICKS = 12;
/** Ways worse than the best so far by this much are dropped. */
const SEARCH_MARGIN = 70;
/** Wide enough to give up two hits for a dodge. */
const DODGE_MARGIN = 160;
/** For a tile beside the column, where the scythe does not reach. */
const OFF_COLUMN_COST = 3;
/** Roughly the hitpoints each takes, and more for what it does besides. */
const HAZARD_COST = {
  acidPool: 8,
  fallingCrystal: 25,
  crystalBurst: 45,
  lightning: 60,
  bombRing: 20,
  portalTile: 14,
  flameWall: 90,
};
const BOMB_RADIUS = 3;
const RUN_TILES = 2;

const planners = new Map<string, CyclePlanner>();

/** Solving takes a moment, so each wall and element's is kept. */
function plannerFor(side: OlmSide, flameWalls: boolean): CyclePlanner {
  const key = `${side}-${flameWalls}`;
  let planner = planners.get(key);
  if (!planner) {
    const rowAt = (s: number) => (side === 'east' ? OLM_ARENA_RECT.centerY - s : OLM_ARENA_RECT.centerY + s);
    const stops: { row: number; cost: number }[] = [];
    for (let row = OLM_ARENA_RECT.minY; row <= OLM_ARENA_RECT.maxY; row++) {
      stops.push({ row, cost: STOPS.get(lateralOffset(side, row)) ?? OTHER_STOP_COST });
    }
    const [near, far] = HAND_ROWS.map(rowAt).sort((a, b) => a - b);
    planner = new CyclePlanner({
      side,
      claw: 'left',
      attackSpeed: SCYTHE_SPEED,
      attackRows: [near, far],
      flameWalls,
      stops,
    });
    planners.set(key, planner);
  }
  return planner;
}

interface Situation {
  readonly olm: GreatOlmPublicState;
  readonly planner: CyclePlanner;
  readonly tile: Coordinate;
  readonly cycle: CycleState;
}

interface UpcomingStep {
  readonly step: OlmCycleStep;
  readonly kind: 'turn' | 'attack' | 'free';
  readonly special: boolean;
}

/** The player and the head on some tick ahead, on any floor tile. */
interface SearchNode {
  readonly tile: Coordinate;
  /** What they are after: the hand, a tile they are still running to, or nothing. */
  readonly after: 'hand' | Coordinate | null;
  readonly cycle: CycleState;
  readonly cost: number;
  readonly click: OlmGuideTarget | null;
  /** His step on this tick, if he took one. */
  readonly headStep: UpcomingStep | null;
  readonly previous: SearchNode | null;
}

/**
 * Null while there is no Melee Hand to play the method on: in the Head Phase, between phases, and in phases
 * 1 and 2 until the Mage Hand is down, as it clenches before then. Null too without a scythe.
 */
export function olmScytheGuide(state: SimulationState): OlmGuidePlan | null {
  const situation = readSituation(state);
  if (!situation) return null;
  const { planner, cycle } = situation;
  const horizon = hazardTicks(situation);
  const path = searchPath(situation, horizon);
  const last = path[path.length - 1];
  const clicks: OlmGuideCue[] = path.flatMap(({ click }, index) =>
    click ? [{ target: click, ticks: index - 1 }] : [],
  );

  const searched = Math.max(0, path.length - 1);
  const moves: CycleMove[] = [];
  let ahead = last ? cycleOnColumn(last, planner) : cycle;
  const steps = path.slice(1).map(({ headStep }) => headStep);
  while (moves.length < CUE_TICKS + LOOP_TICKS || ahead.mode === 'up' || ahead.mode === 'down') {
    const move = planner.best(ahead);
    moves.push(move);
    steps.push(move.headStep && { step: ahead.step, kind: move.headStep, special: move.special });
    ahead = move.next;
  }
  moves.forEach(({ click }, index) => {
    if (!click || index >= CUE_TICKS) return;
    const ticks = searched + index;
    if (click === 'hand') clicks.push({ target: handTarget, ticks });
    else {
      // A run is one click, on the tile it ends on or is broken off from.
      const end = moves.findIndex(
        ({ next }, at) => at >= index && (next.mode === 'still' || moves[at + 1]?.click != null),
      );
      const { row } = moves[end === -1 ? index : end].next;
      clicks.push({ target: { kind: 'tile', tile: [columnOf(planner.method.side), row] }, ticks });
    }
  });
  return { cues: shownClicks(clicks), fix: fixFor(situation, steps) };
}

let shown: { readonly key: string; readonly plan: OlmGuidePlan | null } | null = null;

/**
 * {@link olmScytheGuide} as a tick shows it, planned once: a click made while the tick shows changes the
 * attack target at once, and must not move the cue it answers before the tick acts on it.
 */
export function shownOlmGuide(state: SimulationState): OlmGuidePlan | null {
  const { currentTick, playerPosition, playerNextAttackTick, isAlive, encounter } = state;
  if (!isGreatOlmSnapshot(encounter)) return null;
  const { side, phase, element, headDirection, cycleStep, headActionTicks, leftClaw, rightClaw } = encounter.state;
  const key = JSON.stringify([
    currentTick,
    playerPosition,
    playerNextAttackTick,
    isAlive,
    hasScythe(state),
    [side, phase, element, headDirection, cycleStep, headActionTicks, leftClaw.state, rightClaw.state],
  ]);
  if (shown?.key !== key) shown = { key, plan: olmScytheGuide(state) };
  return shown.plan;
}

const handTarget: OlmGuideTarget = { kind: 'npc', npcId: OLM_LEFT_CLAW_ACTOR_ID };

function readSituation(state: SimulationState): Situation | null {
  const { encounter, playerPosition: tile, currentTick: tick } = state;
  if (!isGreatOlmSnapshot(encounter) || !state.isAlive || !hasScythe(state)) return null;
  const olm = encounter.state;
  const { headActionTicks, clawHits, side, element, phase } = olm;
  if (phase === 'head' || !headActionTicks || !clawHits || olm.leftClaw.state !== 'active') return null;
  if (state.mechanicsConfig.olmAttacks === false) return null;
  if (phase !== 3 && olm.rightClaw.state === 'active') return null;
  if (!isOlmMainFloorTile(tile[0], tile[1])) return null;

  // Left to heal, the hand gains what a hit would take.
  const healing = olm.leftClaw.autoHealTicks;
  const cooldown = Math.max(1, healing + 1, state.playerNextAttackTick - tick);
  return {
    olm,
    planner: plannerFor(side, element === 'flame' || element === 'empowered'),
    tile,
    cycle: {
      row: tile[1],
      mode: state.attackTarget === OLM_LEFT_CLAW_ACTOR_ID ? 'hand' : 'still',
      cooldown,
      headDirection: olm.headDirection,
      step: olm.cycleStep,
      stepTicks: headActionTicks,
      shiftedAuto: olm.shiftedAuto,
      clawHit: clawHits.left ? 'yes' : 'no',
    },
  };
}

/** Worn, or carried for after the opening special. */
export function hasScythe({ playerEquipment, inventory }: SimulationState): boolean {
  return [playerEquipment.weapon, ...inventory.map((item) => item?.id)].some(
    (id) => id != null && SCYTHES.includes(id),
  );
}

const sameTile = (a: Readonly<Coordinate>, b: Readonly<Coordinate>): boolean => a[0] === b[0] && a[1] === b[1];
const tileKey = ([x, y]: Readonly<Coordinate>): number => x * 64 + y;
const tileDistance = (a: Readonly<Coordinate>, b: Readonly<Coordinate>): number =>
  Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]));

/** Ticks until everything on the floor is done with, or 0 on a clear one beside him. */
function hazardTicks({ olm, tile, cycle, planner }: Situation): number {
  const ends = [
    ...olm.crystalBursts.filter(({ erupted }) => !erupted).map(({ ticksRemaining }) => ticksRemaining + 1),
    ...olm.fallingCrystals.map(({ ticksRemaining }) => ticksRemaining + 1),
    ...olm.portals.map(({ ticksRemaining }) => ticksRemaining + 1),
    ...(olm.crystalBombs ?? []).map(({ ticksRemaining }) => ticksRemaining + 1),
    ...(olm.acidPools ?? []).map(({ ticksRemaining }) => ticksRemaining + 1),
    ...olm.lightningBolts.map(({ y, dy }) => (dy === 1 ? OLM_ARENA_RECT.maxY - y : y - OLM_ARENA_RECT.minY) + 1),
    ...(olm.flameWalls ?? []).map(({ ticksRemaining = 0 }) => ticksRemaining + 1),
    olm.acidDripTicks ?? 0,
  ];
  if (tile[0] !== columnOf(planner.method.side)) {
    // The way in, and out of the first step or two.
    ends.push(Math.ceil(Math.abs(tile[0] - columnOf(planner.method.side)) / RUN_TILES) + 1);
  }
  // The solved cycle starts from a cooldown of its own weapon at most, and a head at most a step away.
  ends.push(cycle.stepTicks - 4, cycle.cooldown - SCYTHE_SPEED);
  return Math.min(Math.max(0, ...ends), Math.max(MAX_HAZARD_TICKS, cycle.stepTicks - 4));
}

/** What a player who starts the tick `ahead` ticks from now on `tile` is hurt by there. */
function hazardCost(olm: GreatOlmPublicState, tile: Coordinate, ahead: number): number {
  let cost = 0;
  const [x, y] = tile;
  const isHere = (hazard: { readonly x: number; readonly y: number }) => hazard.x === x && hazard.y === y;
  for (const burst of olm.crystalBursts) {
    if (!burst.erupted && burst.ticksRemaining === ahead && isHere(burst)) cost += HAZARD_COST.crystalBurst;
  }
  for (const crystal of olm.fallingCrystals) {
    if (crystal.ticksRemaining === ahead && isHere(crystal)) cost += HAZARD_COST.fallingCrystal;
  }
  for (const bolt of olm.lightningBolts) {
    if (bolt.x === x && bolt.y + bolt.dy * ahead === y) cost += HAZARD_COST.lightning;
  }
  if (olm.acidPools?.some((pool) => pool.ticksRemaining >= ahead && isHere(pool))) cost += HAZARD_COST.acidPool;
  for (const bomb of olm.crystalBombs ?? []) {
    const distance = tileDistance(tile, [bomb.x, bomb.y]);
    if (bomb.ticksRemaining === ahead && distance <= BOMB_RADIUS) {
      cost += HAZARD_COST.bombRing * (BOMB_RADIUS + 1 - distance);
    }
  }
  for (const { corridorY, ticksRemaining, closeTicks } of olm.flameWalls ?? []) {
    if (ticksRemaining === ahead && y === corridorY) cost += HAZARD_COST.flameWall;
    if (closeTicks === ahead && Math.abs(y - corridorY) === 1) cost += HAZARD_COST.flameWall;
  }
  for (const portal of olm.portals) {
    if (portal.ticksRemaining === ahead) cost += HAZARD_COST.portalTile * tileDistance(tile, [portal.x, portal.y]);
  }
  return cost;
}

/** The cheapest way through the hazard ticks ahead, node by node from now, for the solved cycle to go on from. */
function searchPath(situation: Situation, ticks: number): SearchNode[] {
  if (ticks === 0) return [];
  const { olm, planner, tile, cycle } = situation;
  const { method } = planner;
  const column = columnOf(method.side);
  const beside = column + (method.side === 'east' ? -1 : 1);
  const [firstHandRow, lastHandRow] = method.attackRows;
  const margin = olm.portals.length > 0 || (olm.flameWalls?.length ?? 0) > 0 ? DODGE_MARGIN : SEARCH_MARGIN;
  /** Whether a closed Flame Wall stands between two tiles, or on the second. */
  const isWalledOff = (from: Coordinate, to: Coordinate, ahead: number): boolean =>
    (olm.flameWalls ?? []).some(({ corridorY, ticksRemaining = 0, closeTicks = 0 }) => {
      if (ahead < closeTicks || ahead >= ticksRemaining) return false;
      const [low, high] = from[1] < to[1] ? [from[1], to[1]] : [to[1], from[1]];
      return [corridorY - 1, corridorY + 1].some((row) => (row > low && row < high) || row === to[1]);
    });
  const paths = new Map<number, Coordinate[]>();
  /** The tile `RUN_TILES` along the way, by the game's own path. */
  const stepTo = (from: Coordinate, to: Coordinate): Coordinate | null => {
    if (sameTile(from, to)) return from;
    const key = tileKey(from) * 4096 + tileKey(to);
    let path = paths.get(key);
    if (!path) {
      path = findPath(from, to);
      paths.set(key, path);
    }
    const end = path[path.length - 1];
    return end && sameTile(end, to) ? path[Math.min(RUN_TILES, path.length) - 1] : null;
  };
  // A run goes to one of the method's own tiles, or a portal; any tile a step away will do to dodge onto.
  const goals: { readonly tile: Coordinate; readonly cost: number; readonly far: boolean }[] = [
    ...method.stops
      .filter(({ row }) => planner.hasRow(row))
      .flatMap(({ row, cost }) => [
        { tile: [column, row] as Coordinate, cost, far: cost < OTHER_STOP_COST },
        { tile: [beside, row] as Coordinate, cost: cost + 1, far: false },
      ]),
    ...olm.portals.map(({ x, y }) => ({ tile: [x, y] as Coordinate, cost: 0, far: true })),
  ];

  let nodes: SearchNode[] = [
    {
      tile,
      after: cycle.mode === 'hand' ? 'hand' : null,
      cycle,
      cost: 0,
      click: null,
      headStep: null,
      previous: null,
    },
  ];
  for (let ahead = 1; ahead <= ticks; ahead++) {
    const reached = new Map<number, SearchNode>();
    let cheapest = Number.POSITIVE_INFINITY;
    const portal = olm.portals.find(({ ticksRemaining }) => ticksRemaining === ahead);
    for (const node of nodes) {
      const head = headAfter(node.cycle, node.tile, method);
      const headStep = head.kind && { step: node.cycle.step, kind: head.kind, special: head.special };
      const base = node.cost + head.cost + hazardCost(olm, node.tile, ahead);
      const from: Coordinate = portal ? [portal.x, portal.y] : node.tile;
      const reach = (to: Coordinate, after: SearchNode['after'], click: OlmGuideTarget | null, cost: number): void => {
        if (isWalledOff(from, to, ahead)) return;
        const attacks =
          after === 'hand' &&
          node.cycle.cooldown <= 1 &&
          to[0] === column &&
          to[1] >= firstHandRow &&
          to[1] <= lastHandRow;
        const total =
          base +
          cost +
          (click ? CYCLE_COST.click : 0) +
          (attacks ? CYCLE_COST.hit : 0) +
          // The acid dripping off the player pools where they stand.
          ((olm.acidDripTicks ?? 0) > ahead && sameTile(to, node.tile) ? HAZARD_COST.acidPool : 0);
        if (total > cheapest + margin) return;
        cheapest = Math.min(cheapest, total);
        const next: CycleState = {
          ...head.state,
          row: to[1],
          mode: after === 'hand' ? 'hand' : 'still',
          cooldown: attacks ? method.attackSpeed : Math.max(1, node.cycle.cooldown - 1),
          clawHit: attacks && head.state.clawHit === 'no' ? 'maybe' : head.state.clawHit,
        };
        const running = after === 'hand' ? after : after && !sameTile(after, to) ? after : null;
        // Everything the ticks after depend on.
        const runningKey = running === null ? 0 : running === 'hand' ? 1 : tileKey(running);
        const key =
          (((tileKey(to) * 4096 + runningKey) * 8 + next.cooldown) * 4 + next.headDirection.length) * 8 +
          (next.shiftedAuto ? 4 : 0) +
          next.clawHit.length;
        const best = reached.get(key);
        if (best && best.cost <= total) return;
        reached.set(key, { tile: to, after: running, cycle: next, cost: total, click, headStep, previous: node });
      };

      const besideHand: Coordinate = [column, Math.min(lastHandRow, Math.max(firstHandRow, from[1]))];
      const toHand = stepTo(from, besideHand);
      if (toHand) reach(toHand, 'hand', node.after === 'hand' ? null : handTarget, 0);
      if (node.after === null) reach(from, null, null, 0);
      else if (node.after !== 'hand') {
        const on = stepTo(from, node.after);
        if (on) reach(on, node.after, null, 0);
      }
      for (const goal of goals) {
        const distance = tileDistance(goal.tile, from);
        if (distance === 0 ? node.after === null : distance > RUN_TILES && !goal.far) continue;
        const to = stepTo(from, goal.tile);
        if (to) reach(to, goal.tile, { kind: 'tile', tile: goal.tile }, goal.cost);
      }
    }
    nodes = [...reached.values()];
  }

  let best = nodes[0];
  let bestCost = Number.POSITIVE_INFINITY;
  for (const node of nodes) {
    const cost =
      node.cost + planner.costFrom(cycleOnColumn(node, planner)) + OFF_COLUMN_COST * Math.abs(node.tile[0] - column);
    if (cost < bestCost) {
      best = node;
      bestCost = cost;
    }
  }
  const path: SearchNode[] = [];
  for (let node: SearchNode | null = best; node; node = node.previous) path.unshift(node);
  return path;
}

/** Where a search ends, as the solved cycle has it: on the column, running if they still are. */
function cycleOnColumn({ tile, after, cycle }: SearchNode, planner: CyclePlanner): CycleState {
  if (after === null || after === 'hand' || after[1] === tile[1]) return { ...cycle, row: tile[1] };
  const up = after[1] > tile[1];
  const mode = up ? 'up' : 'down';
  // The solved cycle has no state for a run with nowhere left to end.
  return Number.isFinite(planner.costFrom({ ...cycle, row: tile[1], mode })) ? { ...cycle, mode } : cycle;
}

/** The next click, the one after it while the first is due now, and any that follow on ticks in a row. */
function shownClicks(clicks: readonly OlmGuideCue[]): OlmGuideCue[] {
  const shown = clicks.slice(0, 1);
  for (const click of clicks.slice(1, MAX_CUES)) {
    const before = shown[shown.length - 1];
    if (click.ticks !== before.ticks + 1 && before.ticks !== 0) break;
    shown.push(click);
  }
  return shown;
}

function fixFor({ olm, tile }: Situation, steps: readonly (UpcomingStep | null)[]): OlmCycleFix | null {
  const isLoopFrom = (tick: number): boolean => {
    const coming = steps.slice(tick, tick + LOOP_TICKS);
    return (
      coming.filter((step) => step?.kind === 'attack').length <= 1 && !coming.some((step) => step?.special === true)
    );
  };
  const special = specialOut(olm, tile[1]);
  const seen = [...(special ? [special] : []), FACING_TEXT[olm.headDirection]];
  if (isLoopFrom(0)) return special ? { seen, now: 'You are still in the loop: carry on', back: 0 } : null;

  const next = steps.find((step) => step !== null);
  let back = 1;
  while (back < CUE_TICKS && !isLoopFrom(back)) back++;
  return { seen, now: next ? nextStepText(next) : 'Follow the clicks', back };
}

const FACING_TEXT = {
  LEFT: 'He faces the Mage Hand',
  MIDDLE: 'He faces the middle',
  RIGHT: 'He faces the Melee Hand',
} as const;

/** What is still on the floor for the player to answer, or null: a special, or a Flame Wall they are in. */
function specialOut(olm: GreatOlmPublicState, row: number): string | null {
  if (olm.crystalBursts.length > 0) return 'Crystal Burst: step off your tile';
  if ((olm.flameWalls ?? []).some(({ corridorY }) => corridorY === row)) return 'Flame Wall: get out before it closes';
  if (olm.portals.length > 0) return 'Teleport: get to your portal';
  if (olm.lightningBolts.length > 0) return 'Lightning: step out of its line';
  return olm.leftClaw.autoHealTicks > 0 ? 'The hand is healing: do not hit it' : null;
}

function nextStepText({ kind, step, special }: UpcomingStep): string {
  if (kind === 'turn') {
    if (step === OLM_CYCLE_STEP.SPECIAL) return 'Get out of his sight to skip the special';
    return step === OLM_CYCLE_STEP.NULL
      ? 'Get out of his sight to turn him'
      : 'Get out of his sight to skip his attack';
  }
  if (special) return 'Too late to skip his special';
  return kind === 'attack' ? 'Take his next attack and keep hitting' : 'He does nothing next: keep hitting';
}
