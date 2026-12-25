import type { Coordinate, SimulationState } from '../../types/simulation';
import { lateralOffset, OLM_ARENA_RECT, type OlmSide } from './constants';
import { type CycleMove, CyclePlanner, type CycleState, columnOf } from './cyclePlanner';
import {
  type FollowedTick,
  type GuideGoal,
  type GuidePosition,
  type HandMethod,
  handTarget,
  hasAny,
  type OlmGuidePlan,
  planGuide,
  readFight,
} from './guidePlan';

/**
 * The scythe's 3:1 on the Melee Hand (docs/encounters/olm-scythe-method.md): which tile to click, or when to
 * click the hand, from wherever the fight stands.
 *
 * It plans afresh from each displayed state. The way round his cycle is the {@link CyclePlanner}'s; over it,
 * a short search finds a way through whatever is on the floor. So there is no script to fall off: after a
 * special, a late click or a wrong turn, the next click shown is already the way back.
 */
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

/** Once round his cycle, in which the method takes one attack and no special. */
const LOOP = { ticks: 16, attacks: 1 } as const;
/** For a tile beside the column, where the scythe does not reach. */
const OFF_COLUMN_COST = 3;
const RUN_TILES = 2;

const methods = new Map<string, HandMethod>();

/** Solving takes a moment, so each wall and element's is kept. */
function methodFor(side: OlmSide, flameWalls: boolean): HandMethod {
  const key = `${side}-${flameWalls}`;
  let method = methods.get(key);
  if (!method) {
    method = scytheMethod(side, flameWalls);
    methods.set(key, method);
  }
  return method;
}

function scytheMethod(side: OlmSide, flameWalls: boolean): HandMethod {
  const column = columnOf(side);
  const beside = column + (side === 'east' ? -1 : 1);
  const rowAt = (s: number) => (side === 'east' ? OLM_ARENA_RECT.centerY - s : OLM_ARENA_RECT.centerY + s);
  const stops: { row: number; cost: number }[] = [];
  for (let row = OLM_ARENA_RECT.minY; row <= OLM_ARENA_RECT.maxY; row++) {
    stops.push({ row, cost: STOPS.get(lateralOffset(side, row)) ?? OTHER_STOP_COST });
  }
  const [firstHandRow, lastHandRow] = HAND_ROWS.map(rowAt).sort((a, b) => a - b);
  const planner = new CyclePlanner({
    side,
    claw: 'left',
    attackSpeed: SCYTHE_SPEED,
    attackRows: [firstHandRow, lastHandRow],
    flameWalls,
    stops,
  });
  // A run goes to one of the method's own tiles; any tile a step away will do to dodge onto.
  const goals: readonly GuideGoal[] = stops
    .filter(({ row }) => planner.hasRow(row))
    .flatMap(({ row, cost }) => [
      { tile: [column, row] as Coordinate, cost, far: cost < OTHER_STOP_COST },
      { tile: [beside, row] as Coordinate, cost: cost + 1, far: false },
    ]);
  const hand = handTarget('left');
  const awayFrom = (tile: Coordinate) => Math.abs(tile[0] - column);

  return {
    side,
    claw: 'left',
    hand,
    attackSpeed: SCYTHE_SPEED,
    flameWalls,
    goals: () => goals,
    towardHand(from, stepTo) {
      const tile = stepTo(from, [column, Math.min(lastHandRow, Math.max(firstHandRow, from[1]))]);
      return tile && { tile, reaches: tile[0] === column && tile[1] >= firstHandRow && tile[1] <= lastHandRow };
    },
    // The way in, and out of the first step or two.
    ticksToJoin: (tile) => (tile[0] === column ? 0 : Math.ceil(awayFrom(tile) / RUN_TILES) + 1),
    costFrom: (at) => planner.costFrom(cycleOnColumn(at, planner)) + OFF_COLUMN_COST * awayFrom(at.tile),
    follow(at, ticks) {
      const moves: CycleMove[] = [];
      const steps: CycleState[] = [];
      let ahead = cycleOnColumn(at, planner);
      while (moves.length < ticks || ahead.mode === 'up' || ahead.mode === 'down') {
        const move = planner.best(ahead);
        moves.push(move);
        steps.push(ahead);
        ahead = move.next;
      }
      return moves.map(({ click, headStep, special }, index): FollowedTick => {
        let target = click === 'hand' ? hand : null;
        if (click && click !== 'hand') {
          // A run is one click, on the tile it ends on or is broken off from.
          const end = moves.findIndex(
            ({ next }, later) => later >= index && (next.mode === 'still' || moves[later + 1]?.click != null),
          );
          target = { kind: 'tile', tile: [column, moves[end === -1 ? index : end].next.row] };
        }
        return { click: target, headStep: headStep && { step: steps[index].step, kind: headStep, special } };
      });
    },
    loop: LOOP,
  };
}

/** Where a player stands, as the solved cycle has it: on the column, running if they still are. */
function cycleOnColumn({ tile, after, cycle }: GuidePosition, planner: CyclePlanner): CycleState {
  if (after === null || typeof after === 'string' || after[1] === tile[1]) return { ...cycle, row: tile[1] };
  const up = after[1] > tile[1];
  const mode = up ? 'up' : 'down';
  // The solved cycle has no state for a run with nowhere left to end.
  return Number.isFinite(planner.costFrom({ ...cycle, row: tile[1], mode })) ? { ...cycle, mode } : cycle;
}

/**
 * Null while there is no Melee Hand to play the method on: in the Head Phase, between phases, and in phases
 * 1 and 2 until the Mage Hand is down, as it clenches before then. Null too without a scythe.
 */
export function olmScytheGuide(state: SimulationState): OlmGuidePlan | null {
  const fight = hasAny(state, SCYTHES) ? readFight(state, 'left') : null;
  if (!fight) return null;
  const { side, element, phase, rightClaw } = fight.olm;
  if (phase !== 3 && rightClaw.state === 'active') return null;
  return planGuide({ ...fight, method: methodFor(side, element === 'flame' || element === 'empowered') });
}
