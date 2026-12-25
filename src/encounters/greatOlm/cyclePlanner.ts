import type { Coordinate } from '../../types/simulation';
import {
  canSpawnOlmFlameWallAt,
  isOlmMainFloorTile,
  OLM_ARENA_RECT,
  OLM_CYCLE_STEP,
  type OlmCycleStep,
  type OlmHeadDirection,
  type OlmSide,
} from './constants';
import { resolveOlmHeadStep } from './headStep';

/**
 * The best way round Olm's 16-tick cycle on one of his hands, from anywhere in it. It is solved once per
 * wall, weapon and element, by his own rules, over every state the player can be in on the column beside
 * him: their row, his facing, what he owes, the weapon's cooldown and which way they are running. So a
 * cycle that has slipped needs no answer of its own: the way back is the best way on from there.
 *
 * It knows nothing of hazards on the floor, which come and go: the guide looks out for those itself.
 */
export interface CycleMethod {
  readonly side: OlmSide;
  readonly claw: 'left' | 'right';
  /** Ticks between attacks. */
  readonly attackSpeed: number;
  /** Rows of the column the weapon reaches the hand from. */
  readonly attackRows: readonly [first: number, last: number];
  /** He can cast a Flame Wall in the place of an attack. */
  readonly flameWalls: boolean;
  /** Rows to end a run on, each with how much it is passed over for the ones before it. */
  readonly stops: readonly { readonly row: number; readonly cost: number }[];
}

/** Which way the player is going: nowhere, after the hand, or running up or down the column. */
export type CycleMode = 'still' | 'hand' | 'up' | 'down';

/** The player and the head as they stand between two ticks. */
export interface CycleState {
  readonly row: number;
  readonly mode: CycleMode;
  /** Ticks until the next attack can go off: 1 or less is on the coming tick. */
  readonly cooldown: number;
  readonly headDirection: OlmHeadDirection;
  /** The step to come, and the ticks until it: 1 is on the coming tick. */
  readonly step: OlmCycleStep;
  readonly stepTicks: number;
  readonly shiftedAuto: boolean;
  /** Whether a hit to turn him has landed on the hand. `maybe`: an attack still to be made, which can miss. */
  readonly clawHit: 'no' | 'maybe' | 'yes';
}

export type CycleClick = 'hand' | { readonly row: number };

/** One tick of the way: what to click for it, if anything, and what it brought. */
export interface CycleMove {
  readonly click: CycleClick | null;
  readonly next: CycleState;
  readonly attacks: boolean;
  /** What his step on this tick did, or null when he took none. */
  readonly headStep: 'turn' | 'attack' | 'free' | null;
  readonly special: boolean;
}

export const CYCLE_COST = {
  click: 1,
  hit: -40,
  headAttack: 15,
  /** On top, where the attack could be a Flame Wall: it pens the player in for 11 ticks. */
  flameWall: 40,
  special: 80,
  /** A turn that comes only if an attack still to be made does not miss. */
  hangsOnHit: 12,
} as const;

const DIRECTIONS: readonly OlmHeadDirection[] = ['LEFT', 'MIDDLE', 'RIGHT'];
const MODES: readonly CycleMode[] = ['still', 'hand', 'up', 'down'];
const CLAW_HITS = ['no', 'maybe', 'yes'] as const;
const STEP_TICKS = 4;
const CYCLE_TICKS = 16;
const RUN_TILES = 2;
/** Rounds of the cycle solved back from its end: by then the choice from every state has settled. */
const SOLVED_CYCLES = 7;

export class CyclePlanner {
  private readonly rows: number[] = [];
  private readonly cooldowns: number;
  private readonly states: number;
  private readonly stopCosts: ReadonlyMap<number, number>;
  /** For each tick of the cycle, the cost of the best way on from each state. */
  private readonly costs: Float64Array[];

  constructor(readonly method: CycleMethod) {
    for (let y = OLM_ARENA_RECT.minY; y <= OLM_ARENA_RECT.maxY; y++) {
      if (isOlmMainFloorTile(columnOf(method.side), y)) this.rows.push(y);
    }
    this.stopCosts = new Map(method.stops.flatMap(({ row, cost }) => (this.rows.includes(row) ? [[row, cost]] : [])));
    this.cooldowns = method.attackSpeed;
    this.states = this.rows.length * MODES.length * this.cooldowns * DIRECTIONS.length * 2 * CLAW_HITS.length;
    this.costs = Array.from({ length: CYCLE_TICKS }, () => new Float64Array(this.states));
    this.solve();
  }

  /** The best move from `state`. A click is made in time for the coming tick. */
  best(state: CycleState): CycleMove {
    let best: CycleMove | null = null;
    let bestCost = Number.POSITIVE_INFINITY;
    for (const { move, cost } of this.moves(state)) {
      const total = cost + this.costFrom(move.next);
      if (total < bestCost - 1e-9) {
        best = move;
        bestCost = total;
      }
    }
    if (!best) throw new Error('A cycle state has no move');
    return best;
  }

  /** What the best way on from `state` costs, for comparing states on the same tick of the cycle. */
  costFrom(state: CycleState): number {
    return this.costs[tickOfCycle(state)][this.indexOf(state)];
  }

  hasRow(row: number): boolean {
    return this.rows.includes(row);
  }

  private solve(): void {
    const everyState = Array.from({ length: CYCLE_TICKS }, (_, tick) => this.statesOn(tick));
    // The way on from a state is the same each time round: what it leads to, and at what cost.
    const next = everyState.map((states) =>
      states.map((state) =>
        this.moves(state).map(({ move, cost }) => ({
          tick: tickOfCycle(move.next),
          index: this.indexOf(move.next),
          cost,
        })),
      ),
    );
    for (let cycle = 0; cycle < SOLVED_CYCLES; cycle++) {
      for (let tick = CYCLE_TICKS - 1; tick >= 0; tick--) {
        const costs = this.costs[tick];
        next[tick].forEach((moves, index) => {
          let best = Number.POSITIVE_INFINITY;
          for (const move of moves) best = Math.min(best, move.cost + this.costs[move.tick][move.index]);
          costs[index] = best;
        });
      }
    }
  }

  private statesOn(tick: number): CycleState[] {
    const step = Math.floor(tick / STEP_TICKS) as OlmCycleStep;
    const stepTicks = STEP_TICKS - (tick % STEP_TICKS);
    const states: CycleState[] = [];
    for (const row of this.rows)
      for (const mode of MODES)
        for (let cooldown = 1; cooldown <= this.cooldowns; cooldown++)
          for (const headDirection of DIRECTIONS)
            for (const shiftedAuto of [false, true])
              for (const clawHit of CLAW_HITS)
                states.push({ row, mode, cooldown, headDirection, step, stepTicks, shiftedAuto, clawHit });
    return states;
  }

  /** Where {@link statesOn} lists `state`. */
  private indexOf({ row, mode, cooldown, headDirection, shiftedAuto, clawHit }: CycleState): number {
    let index = this.rows.indexOf(row);
    index = index * MODES.length + MODES.indexOf(mode);
    index = index * this.cooldowns + Math.min(this.cooldowns, Math.max(1, cooldown)) - 1;
    index = index * DIRECTIONS.length + DIRECTIONS.indexOf(headDirection);
    index = index * 2 + (shiftedAuto ? 1 : 0);
    return index * CLAW_HITS.length + CLAW_HITS.indexOf(clawHit);
  }

  /** Everything the player can do for the coming tick. */
  private moves(state: CycleState): { readonly move: CycleMove; readonly cost: number }[] {
    const head = headAfter(state, [columnOf(this.method.side), state.row], this.method);
    const found: { move: CycleMove; cost: number }[] = [];
    const add = (click: CycleClick | null, row: number, mode: CycleMode, cost: number): void => {
      const [first, last] = this.method.attackRows;
      const attacks = mode === 'hand' && state.cooldown <= 1 && row >= first && row <= last;
      found.push({
        move: {
          click,
          next: {
            ...head.state,
            row,
            mode,
            cooldown: attacks ? this.method.attackSpeed : Math.max(1, state.cooldown - 1),
            clawHit: attacks && head.state.clawHit === 'no' ? 'maybe' : head.state.clawHit,
          },
          attacks,
          headStep: head.kind,
          special: head.special,
        },
        cost: head.cost + cost + (click ? CYCLE_COST.click : 0) + (attacks ? CYCLE_COST.hit : 0),
      });
    };

    const { row, mode } = state;
    const toHand = this.stepToHand(row);
    // A run broken off was one to where it was broken off.
    const brokenOff = mode === 'up' || mode === 'down' ? (this.stopCosts.get(row) ?? Number.POSITIVE_INFINITY) : 0;
    if (mode === 'hand') add(null, toHand, 'hand', 0);
    else {
      add('hand', toHand, 'hand', brokenOff);
      if (mode === 'still') add(null, row, 'still', 0);
    }
    for (const way of ['up', 'down'] as const) {
      const sign = way === 'up' ? 1 : -1;
      const click = mode === way ? null : { row };
      const turnedBack = click ? brokenOff : 0;
      for (let tiles = 1; tiles <= RUN_TILES; tiles++) {
        const stop = this.stopCosts.get(row + sign * tiles);
        // Where the run ends is chosen with the click, but costs nothing to settle on the way.
        if (stop !== undefined)
          add(click && { row: row + sign * tiles }, row + sign * tiles, 'still', stop + turnedBack);
      }
      const on = row + sign * RUN_TILES;
      const goesOn = [...this.stopCosts.keys()].some((stop) => sign * (stop - on) > 0);
      if (this.rows.includes(on) && goesOn) add(click && { row: on }, on, way, turnedBack);
    }
    return found;
  }

  private stepToHand(row: number): number {
    const [first, last] = this.method.attackRows;
    if (row < first) return Math.min(first, row + RUN_TILES);
    return row > last ? Math.max(last, row - RUN_TILES) : row;
  }
}

/** The floor column beside the wall Olm is on. */
export function columnOf(side: OlmSide): number {
  return side === 'east' ? OLM_ARENA_RECT.maxX : OLM_ARENA_RECT.minX;
}

function tickOfCycle({ step, stepTicks }: CycleState): number {
  return step * STEP_TICKS + (STEP_TICKS - stepTicks);
}

/** The head after the coming tick, with the player still on `tile` as it begins, and what that costs them. */
export function headAfter(
  state: CycleState,
  tile: Readonly<Coordinate>,
  {
    side,
    claw,
    flameWalls,
    headAttackCost = CYCLE_COST.headAttack,
  }: Pick<CycleMethod, 'side' | 'claw' | 'flameWalls'> & { readonly headAttackCost?: number },
): {
  readonly state: CycleState;
  readonly kind: CycleMove['headStep'];
  readonly special: boolean;
  readonly cost: number;
} {
  if (state.stepTicks > 1) {
    return { state: { ...state, stepTicks: state.stepTicks - 1 }, kind: null, special: false, cost: 0 };
  }
  const resolve = (hit: boolean) =>
    resolveOlmHeadStep(
      { ...state, side, leftClawHit: hit && claw === 'left', rightClawHit: hit && claw === 'right' },
      tile,
    );
  const result = resolve(state.clawHit !== 'no');
  let cost = 0;
  if (result.kind === 'attack') {
    cost += headAttackCost;
    if (flameWalls && canSpawnOlmFlameWallAt(tile, state.headDirection, side)) cost += CYCLE_COST.flameWall;
  }
  if (result.allowsSpecial) cost += CYCLE_COST.special;
  if (state.clawHit === 'maybe' && resolve(false).headDirection !== result.headDirection) cost += CYCLE_COST.hangsOnHit;
  return {
    state: {
      ...state,
      headDirection: result.headDirection,
      step: ((state.step + 1) % (OLM_CYCLE_STEP.SPECIAL + 1)) as OlmCycleStep,
      stepTicks: STEP_TICKS,
      shiftedAuto: result.shiftedAuto,
      clawHit: result.keepsClawHits ? state.clawHit : 'no',
    },
    kind: result.kind,
    special: result.allowsSpecial,
    cost,
  };
}
