import type { Coordinate, SimulationState } from '../../types/simulation';
import { isOlmMainFloorTile, type OlmSide } from './constants';
import { FloorPlanner, type FloorState } from './floorPlanner';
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
 * Tumeken's shadow on the Mage Hand (docs/encounters/olm-shadow-method.md): 12:0 with Olm on the west wall,
 * 8:1 with him on the east. Planned as the scythe's guide is, over the whole floor: see {@link FloorPlanner}.
 */
export const SHADOWS: readonly number[] = [27275];
const SHADOW_SPEED = 5;
/** From further away than Accurate's, a click on the hand does not pull the player the way the method needs. */
const SHADOW_RANGE = 8;
/** Its style: the other is Longrange. */
export const ACCURATE = 0;
/** About what it lands on the hand in the gear for it. */
const HIT_CHANCE = 0.9;
/** Dear enough that on the east wall he takes about one in 56 ticks. */
const HEAD_ATTACK_COST = 26;

/** The three tiles each wall's loop runs between. */
const SHADOW_TILES: Readonly<Record<OlmSide, readonly Coordinate[]>> = {
  west: [
    [31, 48],
    [31, 50],
    [35, 44],
  ],
  east: [
    [28, 38],
    [28, 50],
    [31, 38],
  ],
};
/** West he only ever turns. */
const LOOPS = { west: { ticks: 16, attacks: 0 }, east: { ticks: 48, attacks: 1 } } as const;

const TILE_COST = 0.2;
const DODGE_COST = 1;
const DODGE_STEPS = [-2, -1, 0, 1, 2] as const;

const methods = new Map<OlmSide, HandMethod>();

/** Solving takes a moment, so each wall's is kept. */
function methodFor(side: OlmSide): HandMethod {
  let method = methods.get(side);
  if (!method) {
    method = shadowMethod(side);
    methods.set(side, method);
  }
  return method;
}

function shadowMethod(side: OlmSide): HandMethod {
  const tiles = SHADOW_TILES[side];
  // Taking his attack where no Flame Wall can be cast costs nothing, so it is one loop for every element.
  const rules = {
    side,
    claw: 'right',
    attackSpeed: SHADOW_SPEED,
    flameWalls: true,
    headAttackCost: HEAD_ATTACK_COST,
  } as const;
  const planner = new FloorPlanner({ ...rules, attackRange: SHADOW_RANGE, tiles, hitChance: HIT_CHANCE });
  const runs: readonly GuideGoal[] = tiles.map((tile) => ({ tile, cost: TILE_COST, far: true }));
  const goals = new Map<string, readonly GuideGoal[]>();
  const hand = handTarget('right');

  const floorState = ({ tile, after, cycle }: GuidePosition): FloorState => {
    // A run seen on one of the method's tiles is taken to end there.
    const isDone = after === null || (after === 'running' && tiles.some((goal) => String(goal) === String(tile)));
    return { tile, mode: isDone ? 'still' : after === 'hand' ? 'hand' : 'running', cycle };
  };

  return {
    ...rules,
    hand,
    goals(from) {
      const key = String(from);
      let near = goals.get(key);
      if (!near) {
        near = [...runs, ...dodgesFrom(from)];
        goals.set(key, near);
      }
      return near;
    },
    towardHand: (from) => planner.towardHand(from),
    ticksToJoin: () => 0,
    costFrom: (at) => planner.costFrom(floorState(at)),
    follow(at, ticks) {
      const followed: FollowedTick[] = [];
      let ahead = floorState(at);
      let runningTo = Array.isArray(at.after) ? String(at.after) : null;
      while (followed.length < ticks) {
        const { aim, headStep, special, next } = planner.best(ahead);
        // A run is one click, and so is the hand until the player leaves it.
        const isNew = aim === 'hand' ? ahead.mode !== 'hand' : aim !== null && String(aim) !== runningTo;
        followed.push({
          click: !isNew ? null : aim === 'hand' ? hand : { kind: 'tile', tile: aim as Coordinate },
          headStep: headStep && { step: ahead.cycle.step, kind: headStep, special },
        });
        runningTo = aim === null || aim === 'hand' ? null : String(aim);
        ahead = next;
      }
      return followed;
    },
    loop: LOOPS[side],
  };
}

/** One tick away in any direction, walked or run. */
function dodgesFrom([x, y]: Coordinate): GuideGoal[] {
  const dodges: GuideGoal[] = [];
  for (const dx of DODGE_STEPS) {
    for (const dy of DODGE_STEPS) {
      const isStraight = dx === 0 || dy === 0 || Math.abs(dx) === Math.abs(dy);
      if (!isStraight || !isOlmMainFloorTile(x + dx, y + dy)) continue;
      dodges.push({ tile: [x + dx, y + dy], cost: DODGE_COST, far: false });
    }
  }
  return dodges;
}

/**
 * Null while the Mage Hand is not there to hit, and without a shadow. In phase 3, where both hands are up
 * and either can come first, the weapon worn chooses.
 */
export function olmShadowGuide(state: SimulationState): OlmGuidePlan | null {
  const fight = hasAny(state, SHADOWS) ? readFight(state, 'right') : null;
  if (!fight) return null;
  const { weapon } = state.playerEquipment;
  if (weapon == null || !SHADOWS.includes(weapon)) {
    return fight.olm.phase === 3 ? null : getReady('The Mage Hand is up', "Put on Tumeken's shadow");
  }
  if (state.selectedAttackStyleIndex !== ACCURATE) {
    return getReady('Your shadow is on Longrange', 'Set it to Accurate in the Combat Options tab');
  }
  return planGuide({ ...fight, method: methodFor(fight.olm.side) });
}

function getReady(seen: string, now: string): OlmGuidePlan {
  return { cues: [], cycle: null, fix: { seen: [seen], now, back: 0 } };
}
