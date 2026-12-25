import { isGreatOlmSnapshot } from '../../core/encounters/snapshot';
import { findPath } from '../../core/pathfinder';
import { OLM_LEFT_CLAW_ACTOR_ID, OLM_RIGHT_CLAW_ACTOR_ID } from '../../npcs/olm/constants';
import type { Coordinate, SimulationState } from '../../types/simulation';
import { isOlmMainFloorTile, OLM_ARENA_RECT, type OlmCycleStep, type OlmSide } from './constants';
import { CYCLE_COST, type CycleState, headAfter } from './cyclePlanner';
import { describeCycle } from './cycleWords';
import { onOpenFloor } from './openFloor';
import type { GreatOlmPublicState } from './snapshot';

/**
 * What the Olm Guide's methods share: the clicks to show, the way through whatever is on the floor, and the
 * words for getting back into his cycle. The way round the cycle itself is each method's own, solved ahead.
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
  /** Null before there is a method to follow. */
  readonly cycle: OlmCyclePlace | null;
  /** Null in the loop, with nothing gone wrong. */
  readonly fix: OlmCycleFix | null;
}

/** Where he is in his cycle, how the player can tell, and what to do about his next step, in their words. */
export interface OlmCyclePlace {
  /** The fight's phase, and its element. */
  readonly phase: string;
  readonly facing: string;
  /** The step to come, of A N A S, and the ticks until it: on 1 he takes it on the coming tick. */
  readonly step: OlmCycleStep;
  readonly ticks: number;
  /** What comes on it. */
  readonly due: string;
  /** What he did last that shows it is the one. */
  readonly tell: string;
  readonly action: string;
  readonly why: string;
}

/** Something gone wrong, or something else to answer first. */
export interface OlmCycleFix {
  /** What is out for the player to answer. */
  readonly seen: readonly string[];
  /** What to do besides the cycle's own action, if anything. */
  readonly now: string | null;
  /** Ticks until they are back, or 0 if they never left. */
  readonly back: number;
}

/** The next tick or so of a method's own way on, with nothing on the floor. */
export interface FollowedTick {
  readonly click: OlmGuideTarget | null;
  readonly headStep: UpcomingStep | null;
}

/** A way to play one of his hands. */
export interface HandMethod {
  readonly side: OlmSide;
  readonly claw: 'left' | 'right';
  readonly hand: OlmGuideTarget;
  readonly attackSpeed: number;
  readonly flameWalls: boolean;
  readonly headAttackCost?: number;
  /** Tiles worth a run, and any to step onto for a dodge, from `from`. */
  goals(from: Coordinate): readonly GuideGoal[];
  /** Where a click on the hand takes the player on the coming tick, and whether they can attack from there. */
  towardHand(from: Coordinate, stepTo: StepTo): { readonly tile: Coordinate; readonly reaches: boolean } | null;
  /** The ticks it takes to get where the method can go on from. */
  ticksToJoin(tile: Coordinate): number;
  /** What the method's own best way on costs. */
  costFrom(at: GuidePosition): number;
  /** That way, for `ticks` ticks and to the end of any run they stop in. */
  follow(at: GuidePosition, ticks: number): readonly FollowedTick[];
  /** Kept to, how many attacks the method takes in how many ticks. It never takes a special. */
  readonly loop: { readonly ticks: number; readonly attacks: number };
}

export interface GuideGoal {
  readonly tile: Coordinate;
  readonly cost: number;
  /** Worth a run of several ticks. */
  readonly far: boolean;
}

/** The tile one tick along the way between two, by the game's own path, or null with no way there. */
export type StepTo = (from: Coordinate, to: Coordinate) => Coordinate | null;

export interface GuidePosition {
  readonly tile: Coordinate;
  /** What they are after: the hand, a tile they are still running to, an unknown one, or nothing. */
  readonly after: 'hand' | 'running' | Coordinate | null;
  readonly cycle: CycleState;
}

/** Where the fight itself stands, as a plan starts from it. */
function startOf({ tile, isRunning, cycle }: Situation): GuidePosition {
  return { tile, after: cycle.mode === 'hand' ? 'hand' : isRunning ? 'running' : null, cycle };
}

export interface Situation {
  readonly olm: GreatOlmPublicState;
  readonly method: HandMethod;
  readonly tile: Coordinate;
  /** They moved on the last tick, so may not have stopped. */
  readonly isRunning: boolean;
  readonly cycle: CycleState;
}

/** How far ahead to look for the next click. */
const CUE_TICKS = 16;
const MAX_CUES = 3;
const STEP_TICKS = 4;
/** No hazard on the floor is worth planning further around: the ones after it are not out yet. */
const MAX_HAZARD_TICKS = 12;
/** Ways worse than the best so far by this much are dropped. */
const SEARCH_MARGIN = 30;
/** Wide enough to give up two hits for a dodge. */
const DODGE_MARGIN = 90;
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

export interface UpcomingStep {
  readonly step: OlmCycleStep;
  readonly kind: 'turn' | 'attack' | 'free';
  readonly special: boolean;
}

/** The player and the head on some tick ahead, on any floor tile. */
interface SearchNode extends GuidePosition {
  readonly cost: number;
  /** With the method's own way on from here. */
  readonly expected: number;
  readonly click: OlmGuideTarget | null;
  /** His step on this tick, if he took one. */
  readonly headStep: UpcomingStep | null;
  readonly previous: SearchNode | null;
}

const CLAW_ACTOR_ID = { left: OLM_LEFT_CLAW_ACTOR_ID, right: OLM_RIGHT_CLAW_ACTOR_ID } as const;

export function handTarget(claw: 'left' | 'right'): OlmGuideTarget {
  return { kind: 'npc', npcId: CLAW_ACTOR_ID[claw] };
}

/** Worn, or carried to change to. */
export function hasAny({ playerEquipment, inventory }: SimulationState, ids: readonly number[]): boolean {
  return [playerEquipment.weapon, ...inventory.map((item) => item?.id)].some((id) => id != null && ids.includes(id));
}

/** Where the fight stands for a method on `claw`, or null while that hand is not there to hit. */
export function readFight(state: SimulationState, claw: 'left' | 'right'): Omit<Situation, 'method'> | null {
  const { encounter, playerPosition: tile, currentTick } = state;
  if (!isGreatOlmSnapshot(encounter) || !state.isAlive || state.mechanicsConfig.olmAttacks === false) return null;
  const olm = encounter.state;
  const { headActionTicks, clawHits, phase } = olm;
  const hand = claw === 'left' ? olm.leftClaw : olm.rightClaw;
  if (phase === 'head' || !headActionTicks || !clawHits || hand.state !== 'active') return null;
  if (!isOlmMainFloorTile(tile[0], tile[1])) return null;
  // Left to heal, the Melee Hand gains what a hit would take.
  const healing = claw === 'left' ? olm.leftClaw.autoHealTicks : 0;
  return {
    olm,
    tile,
    isRunning: state.playerIsMoving,
    cycle: {
      row: tile[1],
      mode: state.attackTarget === CLAW_ACTOR_ID[claw] ? 'hand' : 'still',
      cooldown: Math.max(1, healing + 1, state.playerNextAttackTick - currentTick),
      headDirection: olm.headDirection,
      step: olm.cycleStep,
      stepTicks: headActionTicks,
      shiftedAuto: olm.shiftedAuto,
      clawHit: clawHits[claw] ? 'yes' : 'no',
    },
  };
}

/** The clicks to show, and the words for them. */
export function planGuide(situation: Situation): OlmGuidePlan {
  const { method } = situation;
  const path = searchPath(situation, hazardTicks(situation));
  const clicks: OlmGuideCue[] = path.flatMap(({ click }, index) =>
    click ? [{ target: click, ticks: index - 1 }] : [],
  );
  const searched = Math.max(0, path.length - 1);
  const start = path[path.length - 1] ?? startOf(situation);
  const followed = method.follow(start, CUE_TICKS + method.loop.ticks);
  followed.slice(0, CUE_TICKS).forEach(({ click }, index) => {
    if (click) clicks.push({ target: click, ticks: searched + index });
  });
  const steps = [...path.slice(1), ...followed].map(({ headStep }) => headStep);
  const next = steps.find((step) => step !== null) ?? null;
  return {
    cues: shownClicks(clicks),
    cycle: next && describeCycle(situation.olm, next),
    fix: fixFor(situation, steps),
  };
}

const sameTile = (a: Readonly<Coordinate>, b: Readonly<Coordinate>): boolean => a[0] === b[0] && a[1] === b[1];
const tileKey = ([x, y]: Readonly<Coordinate>): number => x * 64 + y;
const tileDistance = (a: Readonly<Coordinate>, b: Readonly<Coordinate>): number =>
  Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]));

/** The solved cycle starts from a cooldown of its own weapon at most, and a head at most a step away. */
function isSolvedFrom({ stepTicks, cooldown }: CycleState, { attackSpeed }: HandMethod): boolean {
  return stepTicks <= STEP_TICKS && cooldown <= attackSpeed;
}

/** Ticks until everything on the floor is done with, or 0 on a clear one beside him. */
function hazardTicks({ olm, tile, cycle, method }: Situation): number {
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
  ends.push(method.ticksToJoin(tile));
  // To where the solved cycle can go on: see isSolvedFrom.
  ends.push(cycle.stepTicks - STEP_TICKS, cycle.cooldown - method.attackSpeed);
  return Math.min(Math.max(0, ...ends), Math.max(MAX_HAZARD_TICKS, cycle.stepTicks - STEP_TICKS));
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

const paths = { east: new Map<number, Coordinate | null>(), west: new Map<number, Coordinate | null>() };

/** The tile `RUN_TILES` along the way, by the game's own path. */
function stepAlong(side: OlmSide, from: Coordinate, to: Coordinate): Coordinate | null {
  if (sameTile(from, to)) return from;
  const key = tileKey(from) * 4096 + tileKey(to);
  let step = paths[side].get(key);
  if (step === undefined) {
    const path = onOpenFloor(side, () => findPath(from, to));
    const end = path[path.length - 1];
    step = end && sameTile(end, to) ? path[Math.min(RUN_TILES, path.length) - 1] : null;
    paths[side].set(key, step);
  }
  return step;
}

/** The cheapest way through the hazard ticks ahead, node by node from now, for the solved cycle to go on from. */
function searchPath(situation: Situation, ticks: number): SearchNode[] {
  if (ticks === 0) return [];
  const { olm, method } = situation;
  const margin = olm.portals.length > 0 || (olm.flameWalls?.length ?? 0) > 0 ? DODGE_MARGIN : SEARCH_MARGIN;
  /** Whether a closed Flame Wall stands between two tiles, or on the second. */
  const isWalledOff = (from: Coordinate, to: Coordinate, ahead: number): boolean =>
    (olm.flameWalls ?? []).some(({ corridorY, ticksRemaining = 0, closeTicks = 0 }) => {
      if (ahead < closeTicks || ahead >= ticksRemaining) return false;
      const [low, high] = from[1] < to[1] ? [from[1], to[1]] : [to[1], from[1]];
      return [corridorY - 1, corridorY + 1].some((row) => (row > low && row < high) || row === to[1]);
    });
  const stepTo: StepTo = (from, to) => stepAlong(method.side, from, to);
  const portals = olm.portals.map(({ x, y }) => ({ tile: [x, y] as Coordinate, cost: 0, far: true }));

  let nodes: SearchNode[] = [
    {
      ...startOf(situation),
      cost: 0,
      expected: 0,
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
      const reach = (
        to: Coordinate,
        after: SearchNode['after'],
        click: OlmGuideTarget | null,
        cost: number,
        reaches = false,
      ): void => {
        if (isWalledOff(from, to, ahead)) return;
        const attacks = reaches && node.cycle.cooldown <= 1;
        const total =
          base +
          cost +
          (click ? CYCLE_COST.click : 0) +
          (attacks ? CYCLE_COST.hit : 0) +
          // The acid dripping off the player pools where they stand.
          ((olm.acidDripTicks ?? 0) > ahead && sameTile(to, node.tile) ? HAZARD_COST.acidPool : 0);
        const next: CycleState = {
          ...head.state,
          row: to[1],
          mode: after === 'hand' ? 'hand' : 'still',
          cooldown: attacks ? method.attackSpeed : Math.max(1, node.cycle.cooldown - 1),
          clawHit: attacks && head.state.clawHit === 'no' ? 'maybe' : head.state.clawHit,
        };
        const running = Array.isArray(after) && sameTile(after, to) ? null : after;
        // Everything the ticks after depend on.
        const runningKey = running === null ? 0 : typeof running === 'string' ? 1 : tileKey(running);
        const key =
          (((tileKey(to) * 4096 + runningKey) * 8 + next.cooldown) * 4 + next.headDirection.length) * 8 +
          (next.shiftedAuto ? 4 : 0) +
          next.clawHit.length;
        const best = reached.get(key);
        if (best && best.cost <= total) return;
        const position = { tile: to, after: running, cycle: next };
        const expected = total + (isSolvedFrom(next, method) ? method.costFrom(position) : 0);
        if (expected > cheapest + margin) return;
        cheapest = Math.min(cheapest, expected);
        reached.set(key, { ...position, cost: total, expected, click, headStep, previous: node });
      };

      const toHand = method.towardHand(from, stepTo);
      if (toHand) reach(toHand.tile, 'hand', node.after === 'hand' ? null : method.hand, 0, toHand.reaches);
      if (node.after === null) reach(from, null, null, 0);
      else if (node.after !== 'hand' && node.after !== 'running') {
        const on = stepTo(from, node.after);
        if (on) reach(on, node.after, null, 0);
      }
      for (const goal of [...method.goals(from), ...portals]) {
        const distance = tileDistance(goal.tile, from);
        if (distance === 0 ? node.after === null : distance > RUN_TILES && !goal.far) continue;
        const to = stepTo(from, goal.tile);
        if (to) reach(to, goal.tile, { kind: 'tile', tile: goal.tile }, goal.cost);
      }
    }
    nodes = [...reached.values()].filter(({ expected }) => expected <= cheapest + margin);
  }

  const best = nodes.reduce((a, b) => (b.expected < a.expected ? b : a));
  const path: SearchNode[] = [];
  for (let node: SearchNode | null = best; node; node = node.previous) path.unshift(node);
  return path;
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

function fixFor({ olm, tile, method }: Situation, steps: readonly (UpcomingStep | null)[]): OlmCycleFix | null {
  const isLoopFrom = (tick: number): boolean => {
    const coming = steps.slice(tick, tick + method.loop.ticks);
    return (
      coming.filter((step) => step?.kind === 'attack').length <= method.loop.attacks &&
      !coming.some((step) => step?.special === true)
    );
  };
  const special = specialOut(olm, tile[1]);
  const seen = special ? [special] : [];
  if (isLoopFrom(0)) return special ? { seen, now: 'You are still in the loop: carry on', back: 0 } : null;

  let back = 1;
  while (back < CUE_TICKS && !isLoopFrom(back)) back++;
  return { seen, now: null, back };
}

/** What is still on the floor for the player to answer, or null: a special, or a Flame Wall they are in. */
function specialOut(olm: GreatOlmPublicState, row: number): string | null {
  if (olm.crystalBursts.length > 0) return 'Crystal Burst: step off your tile';
  if ((olm.flameWalls ?? []).some(({ corridorY }) => corridorY === row)) return 'Flame Wall: get out before it closes';
  if (olm.portals.length > 0) return 'Teleport: get to your portal';
  if (olm.lightningBolts.length > 0) return 'Lightning: step out of its line';
  return olm.leftClaw.autoHealTicks > 0 ? 'The hand is healing: do not hit it' : null;
}
