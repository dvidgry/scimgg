import { isInAttackRange } from '../../core/combat/distance';
import { playerMoveAutopath, playerMoveToNpc } from '../../core/movement';
import type { Coordinate } from '../../types/simulation';
import {
  isOlmMainFloorTile,
  OLM_ARENA_RECT,
  OLM_NPC_SPAWNS,
  type OlmCycleStep,
  type OlmHeadDirection,
  type OlmSide,
} from './constants';
import { CYCLE_COST, type CycleMove, type CycleState, headAfter } from './cyclePlanner';
import { onOpenFloor } from './openFloor';

/**
 * The best way round Olm's cycle on one of his hands with a weapon that fires from across the room, where a
 * click on the hand from out of range pulls the player two tiles toward it as they fire. It is the
 * {@link CyclePlanner}'s work over the whole floor in place of one column: solved once per wall, by the game's
 * own paths, from every tile, for a player who only ever runs to one of the method's few tiles or clicks the
 * hand.
 */
export interface FloorMethod {
  readonly side: OlmSide;
  readonly claw: 'left' | 'right';
  readonly attackSpeed: number;
  readonly attackRange: number;
  /** The tiles to run to. */
  readonly tiles: readonly Coordinate[];
  readonly flameWalls: boolean;
  /** How much an attack of his is worth avoiding, on {@link CYCLE_COST}'s scale. */
  readonly headAttackCost: number;
  /** The share of attacks that land, and so can turn him. */
  readonly hitChance: number;
}

/** On a run, the player goes on until they click: on the tile they are on, to stop there. */
export type FloorMode = 'still' | 'running' | 'hand';

/**
 * The player and the head between two ticks, by what the fight shows: of a player on a run, not where to.
 * The cycle's `row` and `mode` are not read.
 */
export interface FloorState {
  readonly tile: Coordinate;
  readonly mode: FloorMode;
  readonly cycle: CycleState;
}

export interface FloorMove {
  /** What to be after for the coming tick: null is to stay as they are. */
  readonly aim: 'hand' | Coordinate | null;
  readonly next: FloorState;
  readonly attacks: boolean;
  readonly headStep: CycleMove['headStep'];
  readonly special: boolean;
}

/** One way to go on from a tile, whatever his cycle is doing. */
interface Way {
  readonly aim: FloorMove['aim'];
  readonly tile: Coordinate;
  readonly mode: FloorMode;
  /** After the hand, and in range of it at the end of the tick. */
  readonly reaches: boolean;
  readonly cost: number;
}

const DIRECTIONS: readonly OlmHeadDirection[] = ['LEFT', 'MIDDLE', 'RIGHT'];
const STEP_TICKS = 4;
const CYCLE_TICKS = 16;
const CLAW_SIZE = 5;
/** Facing, an owed attack and a claw hit. */
const HEADS = DIRECTIONS.length * 2 * 2;
/** Rounds of his cycle solved back from its end. A loop here can take several, so each is averaged in. */
const SOLVED_CYCLES = 20;
const MODES: readonly FloorMode[] = ['still', 'running', 'hand'];

const sameTile = (a: Readonly<Coordinate>, b: Readonly<Coordinate>): boolean => a[0] === b[0] && a[1] === b[1];

export class FloorPlanner {
  /** Every floor tile in each mode. */
  private readonly nodes: { readonly tile: Coordinate; readonly ways: readonly Way[] }[] = [];
  private readonly nodeAt = new Map<number, number>();
  private readonly pulls = new Map<number, { readonly tile: Coordinate; readonly reaches: boolean }>();
  private readonly perNode: number;
  /** For each tick of the cycle, the cost of the best way on from each state. */
  private readonly costs: Float64Array[];

  constructor(readonly method: FloorMethod) {
    this.perNode = method.attackSpeed * HEADS;
    onOpenFloor(method.side, () => {
      for (let x = OLM_ARENA_RECT.minX; x <= OLM_ARENA_RECT.maxX; x++) {
        for (let y = OLM_ARENA_RECT.minY - 1; y <= OLM_ARENA_RECT.maxY; y++) {
          if (!isOlmMainFloorTile(x, y)) continue;
          const tile: Coordinate = [x, y];
          this.pulls.set(nodeKey(tile, 'still'), this.pullFrom(tile));
          const runs = this.runsFrom(tile);
          for (const mode of MODES) {
            this.nodeAt.set(nodeKey(tile, mode), this.nodes.length);
            this.nodes.push({ tile, ways: [...this.waysHere(tile, mode), ...runs] });
          }
        }
      }
    });
    this.costs = Array.from({ length: CYCLE_TICKS }, () => new Float64Array(this.nodes.length * this.perNode));
    this.solve();
  }

  /** The best move from `state`. A click is made in time for the coming tick. */
  best({ tile, mode, cycle }: FloorState): FloorMove {
    const head = headAfter(cycle, tile, this.method);
    let best: FloorMove | null = null;
    let bestCost = Number.POSITIVE_INFINITY;
    for (const way of this.nodes[this.nodeOf(tile, mode)].ways) {
      const attacks = way.reaches && cycle.cooldown <= 1;
      const next = {
        ...head.state,
        cooldown: attacks ? this.method.attackSpeed : Math.max(1, cycle.cooldown - 1),
        clawHit: attacks && head.state.clawHit !== 'yes' ? 'maybe' : head.state.clawHit,
      } as const;
      const cost =
        way.cost + (attacks ? CYCLE_COST.hit : 0) + this.costFrom({ tile: way.tile, mode: way.mode, cycle: next });
      if (cost >= bestCost - 1e-9) continue;
      bestCost = cost;
      best = {
        aim: way.aim,
        // Followed as if it lands: most do, and a miss is planned for once it shows.
        next: {
          tile: way.tile,
          mode: way.mode,
          cycle: { ...next, clawHit: next.clawHit === 'no' ? 'no' : 'yes' },
        },
        attacks,
        headStep: head.kind,
        special: head.special,
      };
    }
    if (!best) throw new Error('A floor state has no move');
    return best;
  }

  /** What the best way on from `state` costs, for comparing states on the same tick of the cycle. */
  costFrom({ tile, mode, cycle }: FloorState): number {
    const costs = this.costs[cycle.step * STEP_TICKS + (STEP_TICKS - cycle.stepTicks)];
    const at = this.nodeOf(tile, mode) * this.perNode + this.cycleIndex(cycle);
    if (cycle.clawHit !== 'maybe') return costs[at];
    // The claw hit is the lowest bit.
    const { hitChance } = this.method;
    return hitChance * costs[at] + (1 - hitChance) * costs[at - 1];
  }

  /** The way a click on the hand takes the player on the coming tick, and whether they fire from there. */
  towardHand(from: Coordinate): { readonly tile: Coordinate; readonly reaches: boolean } {
    const pull = this.pulls.get(nodeKey(from, 'still'));
    if (!pull) throw new Error(`Not on Olm's floor: ${from}`);
    return pull;
  }

  private nodeOf(tile: Coordinate, mode: FloorMode): number {
    const node = this.nodeAt.get(nodeKey(tile, mode));
    if (node === undefined) throw new Error(`Not on Olm's floor: ${tile}`);
    return node;
  }

  private pullFrom(from: Coordinate): { readonly tile: Coordinate; readonly reaches: boolean } {
    const { side, claw, attackRange } = this.method;
    const hand = OLM_NPC_SPAWNS[side][claw === 'left' ? 'leftClaw' : 'rightClaw'];
    if (isInAttackRange(from, hand, CLAW_SIZE, attackRange, true)) return { tile: from, reaches: true };
    const tile = playerMoveToNpc(from, hand, CLAW_SIZE, true).position;
    return { tile, reaches: isInAttackRange(tile, hand, CLAW_SIZE, attackRange, true) };
  }

  /** To the hand, or staying. */
  private waysHere(from: Coordinate, mode: FloorMode): Way[] {
    const { click } = CYCLE_COST;
    return [
      { ...this.towardHand(from), aim: 'hand', mode: 'hand', cost: mode === 'hand' ? 0 : click },
      mode === 'still'
        ? { aim: null, tile: from, mode: 'still', reaches: false, cost: 0 }
        : { aim: from, tile: from, mode: 'still', reaches: false, cost: click },
    ];
  }

  private runsFrom(from: Coordinate): Way[] {
    const { click } = CYCLE_COST;
    const ways: Way[] = [];
    for (const goal of this.method.tiles) {
      if (sameTile(from, goal)) continue;
      const tile = playerMoveAutopath(from, goal).position;
      ways.push({ aim: goal, tile, mode: sameTile(tile, goal) ? 'still' : 'running', reaches: false, cost: click });
    }
    return ways;
  }

  private solve(): void {
    const { perNode, nodes } = this;
    const { attackSpeed, hitChance } = this.method;
    const { click, hit } = CYCLE_COST;
    const tiles = nodes.length / MODES.length;
    // Flat, as this is tens of millions of steps. Whatever the player is doing, a tile's ways on are the same
    // but for the clicks they take: to the hand, to stay, and its runs from `firstRun` on.
    const handTo = new Int32Array(tiles);
    const reaches = new Uint8Array(tiles);
    const firstRun = new Int32Array(tiles + 1);
    const runs: number[] = [];
    for (let onTile = 0; onTile < tiles; onTile++) {
      for (const way of nodes[onTile * MODES.length].ways) {
        if (way.aim === null) continue;
        const to = this.nodeOf(way.tile, way.mode) * perNode;
        if (way.aim !== 'hand') runs.push(to);
        else {
          handTo[onTile] = to;
          reaches[onTile] = way.reaches ? 1 : 0;
        }
      }
      firstRun[onTile + 1] = runs.length;
    }
    const runTo = Int32Array.from(runs);

    // The head after each tick, which goes by the tile alone.
    const headStates = CYCLE_TICKS * tiles * perNode;
    const headIndex = new Int32Array(headStates);
    const headCost = new Float64Array(headStates);
    for (let tick = 0, at = 0; tick < CYCLE_TICKS; tick++) {
      for (let onTile = 0; onTile < tiles; onTile++) {
        const { tile } = nodes[onTile * MODES.length];
        for (let index = 0; index < perNode; index++, at++) {
          const before = this.cycleAt(index, tick);
          const { state, cost: taken } = headAfter(before, tile, this.method);
          headIndex[at] = this.cycleIndex({ ...state, cooldown: Math.max(1, before.cooldown - 1) });
          headCost[at] = taken;
        }
      }
    }

    const fullCooldown = (attackSpeed - 1) * HEADS;
    for (let cycle = 0; cycle < SOLVED_CYCLES; cycle++) {
      const before = this.costs[0].slice();
      for (let tick = CYCLE_TICKS - 1; tick >= 0; tick--) {
        const costs = this.costs[tick];
        const next = this.costs[(tick + 1) % CYCLE_TICKS];
        for (let onTile = 0; onTile < tiles; onTile++) {
          const headsAt = (tick * tiles + onTile) * perNode;
          const still = onTile * MODES.length * perNode;
          for (let index = 0; index < perNode; index++) {
            const head = headIndex[headsAt + index];
            let run = Number.POSITIVE_INFINITY;
            for (let way = firstRun[onTile]; way < firstRun[onTile + 1]; way++) {
              run = Math.min(run, next[runTo[way] + head] + click);
            }
            const stay = next[still + head];
            let hand = next[handTo[onTile] + head];
            if (index < HEADS && reaches[onTile] === 1) {
              const attacked = handTo[onTile] + fullCooldown + (head % HEADS);
              hand = hit + hitChance * next[attacked | 1] + (1 - hitChance) * next[attacked];
            }
            const taken = headCost[headsAt + index];
            // In the order of MODES.
            costs[still + index] = taken + Math.min(run, stay, hand + click);
            costs[still + perNode + index] = taken + Math.min(run, stay + click, hand + click);
            costs[still + 2 * perNode + index] = taken + Math.min(run, stay + click, hand);
          }
        }
      }
      if (cycle === SOLVED_CYCLES - 1) break;
      const costs = this.costs[0];
      const drift = costs[0] + before[0];
      for (let at = 0; at < costs.length; at++) costs[at] = (costs[at] + before[at] - drift) / 2;
    }
  }

  /** Where `cycle` comes among a node's states: the cooldown first, the claw hit in the lowest bit. */
  private cycleIndex({ cooldown, headDirection, shiftedAuto, clawHit }: CycleState): number {
    let index = Math.min(this.method.attackSpeed, Math.max(1, cooldown)) - 1;
    index = index * DIRECTIONS.length + DIRECTIONS.indexOf(headDirection);
    index = index * 2 + (shiftedAuto ? 1 : 0);
    return index * 2 + (clawHit === 'no' ? 0 : 1);
  }

  private cycleAt(index: number, tick: number): CycleState {
    return {
      row: 0,
      mode: 'still',
      cooldown: Math.floor(index / HEADS) + 1,
      headDirection: DIRECTIONS[Math.floor(index / 4) % DIRECTIONS.length],
      step: Math.floor(tick / STEP_TICKS) as OlmCycleStep,
      stepTicks: STEP_TICKS - (tick % STEP_TICKS),
      shiftedAuto: Math.floor(index / 2) % 2 === 1,
      clawHit: index % 2 === 1 ? 'yes' : 'no',
    };
  }
}

function nodeKey([x, y]: Readonly<Coordinate>, mode: FloorMode): number {
  return (x * 64 + y) * MODES.length + MODES.indexOf(mode);
}
