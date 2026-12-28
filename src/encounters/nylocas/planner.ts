import type { NpcActor } from '../../core/actors/NpcActor';
import { isInAttackRange } from '../../core/combat/distance';
import { selectShieldBashTargets } from '../../core/combat/player/shieldBash';
import { chebyshevDistance } from '../../core/coordinates';
import {
  EXPLOSION_AGE,
  EXPLOSION_REMOVAL_AGE,
  LANE_SPAWNS,
  type NylocasLane,
  type NylocasStyle,
  type PillarKey,
} from '../../npcs/nylocas/constants';
import { nyloStyleAtAge, stepToPillar } from '../../npcs/nylocas/nylo';
import type { Coordinate } from '../../types/simulation';
import { killChance, NYLOCAS_WEAPONS, type WeaponKey } from './arsenal';
import { isIgnored, NYLOCAS_CALLS, type NylocasCall } from './calls';
import { isRoomFloor, NYLOCAS_ROOM } from './constants';
import type { NylocasRole } from './controls';
import { goalStillOn, isGoneInTime, type NylocasGoal } from './goals';
import { pillarFor } from './pillarPaths';
import { LAST_WAVE, NYLOCAS_WAVES, unstalledWaveTick, waveSpawnTile } from './waves';

/**
 * Who hits what. The bots play this plan and the marks show it, so what the player copies is what a teammate would do.
 * It is made again every tick from the room as it stands, so a miss moves it.
 */

export interface PlannedNylo {
  readonly id: string;
  readonly wave: number;
  readonly lane: NylocasLane;
  readonly size: 1 | 2;
  readonly split: boolean;
  readonly styles: readonly NylocasStyle[];
  readonly aggressive: boolean;
  /** The one it walks to; null for one that goes for a player, whose steps are not known ahead. */
  readonly pillar: PillarKey | null;
  /** Ticks since it spawned; negative for one still to come. */
  readonly age: number;
  /** Hitpoints left once every hit on its way has landed. */
  readonly hp: number;
  /** The same, but only for the attacker's own hits, which their XP drops tell them of. Absent, as `hp`. */
  readonly seenHp?: number;
  readonly position: Coordinate;
  /** A dying big's split, still to drop (`comingSplit`). */
  readonly coming?: true;
}

export interface PlanAgent {
  readonly role: NylocasRole;
  readonly tile: Coordinate;
  /** Ticks until it can attack. */
  readonly cooldown: number;
  /** Attacks it has spent on each Nylocas, by id. */
  readonly spent: ReadonlyMap<string, number>;
  /** The ones it can no longer damage. */
  readonly locked: ReadonlySet<string>;
  /** The one it was going for, kept unless something is clearly better, so that the plan does not flicker. */
  readonly keep: string | null;
  /** What it has for its special; 0 without the weapon for it. */
  readonly specialEnergy: number;
}

export interface PlannedHit {
  readonly targetId: string;
  /** Every Nylocas of the weapon's style in its area. The target is first. */
  readonly npcIds: readonly string[];
  readonly weapon: WeaponKey;
  /** Ticks until it can be made. */
  readonly inTicks: number;
  /** Where to stand for it. */
  readonly tile: Coordinate;
  readonly call: NylocasCall | null;
  /** Where splits are about to drop: nothing to hit yet, only a place to be. */
  readonly ready?: true;
}

export interface Plan {
  readonly first: PlannedHit | null;
  /** The call after or behind it. */
  readonly next: PlannedHit | null;
}

/*
 * Policies of this planner, not of the method. They were chosen by playing whole rooms with three bots: these leave most
 * seeds without a stall before wave 29.
 */
/** A call held to at least this age is worth waiting for. */
const APPOINTMENT_AGE = 10;
/** How late fill may make a call. */
const LATE_TICKS = 1;
/** How long a teammate's call keeps others off its Nylocas. Past that, one with nothing better to hit helps. */
const MATE_CALL_AGE = 6;
/** Ticks left at which one is not worth hitting. */
const EXPIRY_TICKS = 8;
/** Ticks from an attack to its target being gone, with some to spare: past that, one that expires is gone sooner. */
const LEFTOVER_TICKS = 8;
/**
 * What a spare hit is worth. From wave 20 every attack counts, as there is more to kill than time to kill it in: a likely
 * kill with a quick weapon comes before one's own style, and a big before a small, as its splits still have to die too.
 */
const FILL_WORTH = {
  capped: { kill: 1.5, wait: 3, speed: 0.3, otherStyle: 4, big: 0, keep: 3 },
  open: { kill: 3, wait: 2, speed: 1, otherStyle: 1, big: 2.5, keep: 1 },
} as const;
/**
 * The melee's cleanup, by each step of `FILL_ORDER` and each tile north: melees first, from south to north. By
 * what is quickest to kill alone, 2:52.8 is made in 8% of rooms rather than 12%.
 */
const CLEANUP_COST = { otherStyle: 2.5, north: 0.1 } as const;
/**
 * What hitting one that would be gone in time for a 2:55.2 is worth less, on a quicker goal. Taken in turn with the rest,
 * the wave 28s cost 6 points of 2:55.2 and gain nothing.
 */
const EXPIRING_COST = 3;
const RUN_TILES = 2;
/** The age at which one has left its lane: standing at the gate is over. */
const IN_ROOM_AGE = 8;
const HORIZON = 14;
/** A call this old is over: whatever is left of it is fill. */
const CALL_OVER_AGE = 34;

export interface FloorStep {
  readonly tile: Coordinate;
  readonly steps: number;
  readonly before: FloorStep | null;
}

/** Steps over the floor from `from` to every tile. */
const floors = new Map<string, ReadonlyMap<string, FloorStep>>();
export function floorSteps(from: Coordinate): ReadonlyMap<string, FloorStep> {
  const known = floors.get(`${from}`);
  if (known) return known;
  const start: FloorStep = { tile: from, steps: 0, before: null };
  const reached = new Map([[`${from}`, start]]);
  const queue = [start];
  for (const at of queue) {
    const { tile, steps } = at;
    for (const [dx, dy] of STEPS) {
      const next: Coordinate = [tile[0] + dx, tile[1] + dy];
      if (!isRoomFloor(next) || reached.has(`${next}`)) continue;
      if (dx !== 0 && dy !== 0 && !(isRoomFloor([next[0], tile[1]]) && isRoomFloor([tile[0], next[1]]))) continue;
      const entry: FloorStep = { tile: next, steps: steps + 1, before: at };
      reached.set(`${next}`, entry);
      queue.push(entry);
    }
  }
  floors.set(`${from}`, reached);
  return reached;
}

/** One tick's run from `from` toward `to`: the tiles stepped on, at most two. */
export function runToward(from: Coordinate, to: Coordinate): Coordinate[] {
  const path: Coordinate[] = [];
  for (let at = floorSteps(from).get(`${to}`) ?? null; at?.before; at = at.before) path.unshift(at.tile);
  return path.slice(0, RUN_TILES);
}

const STEPS: readonly Coordinate[] = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
  [-1, -1],
  [1, -1],
  [-1, 1],
  [1, 1],
];

/** Where it will be in `ticks`: down its lane at a tile a tick, then to its pillar. */
export function positionIn(
  nylo: Pick<PlannedNylo, 'age' | 'lane' | 'position' | 'size' | 'pillar'>,
  ticks: number,
): Coordinate {
  const [dx, dy] = LANE_SPAWNS[nylo.lane].step;
  let [x, y] = nylo.position;
  for (let step = 0; step < Math.min(ticks, ticks + nylo.age); step++) {
    if (x > NYLOCAS_ROOM.maxX || x < NYLOCAS_ROOM.minX || y < NYLOCAS_ROOM.minY) {
      x += dx;
      y += dy;
    } else if (nylo.pillar) {
      const next = stepToPillar({ position: [x, y], size: nylo.size }, nylo.pillar);
      if (!next) break;
      [x, y] = next;
    } else break;
  }
  return [x, y];
}

type Reach = { readonly inTicks: number; readonly tile: Coordinate };

/**
 * The first tick `weapon` can be used on `nylo`, in its own style and from a tile in range. A tick's run comes before
 * its attack. One cannot be hit on the tick it spawns: nobody has seen it yet.
 */
function firstReach(
  nylo: PlannedNylo,
  weapon: WeaponKey,
  floor: ReturnType<typeof floorSteps>,
  earliest: number,
  gate?: number,
  /** For an area: the first tick a tile takes in `least`, and the tile that takes in most. Absent, the nearest. */
  crowd?: { readonly least: number; readonly takenIn: (reach: Reach) => number },
): Reach | null {
  const { style, range } = NYLOCAS_WEAPONS[weapon];
  for (let inTicks = Math.max(0, earliest, 1 - nylo.age); inTicks <= HORIZON; inTicks++) {
    const age = nylo.age + inTicks;
    if (age >= EXPLOSION_AGE) return null;
    if (nyloStyleAtAge(nylo.styles, age) !== style) continue;
    const position = positionIn(nylo, inTicks);
    let best: { reach: Reach; takenIn: number } | null = null;
    for (const { tile, steps } of floor.values()) {
      if (steps > (inTicks + 1) * RUN_TILES) break;
      if (gate !== undefined && nylo.age + inTicks < IN_ROOM_AGE && !isAtGate(tile, nylo.lane, gate)) continue;
      if (!isInAttackRange(tile, position, nylo.size, range, true)) continue;
      // Nobody hits in melee what they stand under.
      if (range === 1 && footprintDistance({ position, size: nylo.size }, tile) === 0) continue;
      const reach = { inTicks, tile };
      if (!crowd) return reach;
      const takenIn = crowd.takenIn(reach);
      if (best ? takenIn > best.takenIn : takenIn >= crowd.least) best = { reach, takenIn };
    }
    if (best) return best.reach;
  }
  return null;
}

/** The floor's tiles `back` from `lane`'s gate, in line with it. */
function isAtGate([x, y]: Coordinate, lane: NylocasLane, back: number): boolean {
  if (lane === 'south') return y === NYLOCAS_ROOM.minY + back && (x === 31 || x === 32);
  return x === (lane === 'east' ? NYLOCAS_ROOM.maxX - back : NYLOCAS_ROOM.minX + back) && (y === 24 || y === 25);
}

const AREA_WEAPONS: ReadonlySet<WeaponKey> = new Set(['scythe', 'chin', 'barrage']);

/** Tiles from `nylo`'s nearest tile. */
export function footprintDistance(nylo: Pick<NpcActor, 'position' | 'size'>, [x, y]: Coordinate): number {
  const dx = Math.max(nylo.position[0] - x, 0, x - (nylo.position[0] + nylo.size - 1));
  const dy = Math.max(nylo.position[1] - y, 0, y - (nylo.position[1] + nylo.size - 1));
  return Math.max(dx, dy);
}

/**
 * What the weapon's area takes in: chinchompas and Barrage a 3 by 3 on the target's south-west tile, the Scythe up to
 * three in an arc of three tiles in front of the attacker.
 */
export function areaTargets<Nylo extends Pick<PlannedNylo, 'id' | 'position' | 'size'>>(
  weapon: WeaponKey,
  target: Nylo,
  attacker: Coordinate,
  nylos: readonly Nylo[],
): Nylo[] {
  if (weapon === 'bulwark') return [target, ...selectShieldBashTargets(attacker, target, nylos)];
  if (!AREA_WEAPONS.has(weapon)) return [target];
  const others = nylos.filter((nylo) => nylo.id !== target.id);
  if (weapon !== 'scythe') return [target, ...others.filter((nylo) => footprintDistance(nylo, target.position) <= 1)];
  if (target.size > 1) return [target];
  const [dx, dy] = [target.position[0] - attacker[0], target.position[1] - attacker[1]];
  const arc: Coordinate[] =
    dx !== 0
      ? [-1, 0, 1].map((side) => [target.position[0], attacker[1] + side])
      : [-1, 0, 1].map((side) => [attacker[0] + side, target.position[1]]);
  if (dx === 0 && dy === 0) return [target];
  return [target, ...others.filter((nylo) => arc.some((tile) => footprintDistance(nylo, tile) === 0))].slice(0, 3);
}

function matches(call: NylocasCall, nylo: Pick<PlannedNylo, 'wave' | 'lane' | 'size' | 'split'>): boolean {
  return (
    nylo.split === (call.split ?? false) &&
    nylo.wave === call.wave &&
    nylo.lane === call.lane &&
    nylo.size === call.size
  );
}

/** The next wave, as it will be if it spawns in `inTicks`. */
export function comingWave(wave: number, inTicks: number): PlannedNylo[] {
  return NYLOCAS_WAVES[wave - 1].map((nylo) => ({
    ...nylo,
    id: `coming-${wave}-${nylo.lane}-${nylo.slot}-${nylo.size}`,
    wave,
    split: false,
    pillar: pillarFor(wave, nylo.lane, nylo.slot),
    age: -inTicks,
    hp: nylo.size * 8,
    position: waveSpawnTile(wave, nylo),
  }));
}

/**
 * What a dying big leaves in `inTicks`: an area hit made later may take it in, and the melee can be there as it drops.
 * It leaves two, whose styles are drawn as they drop. One melee stands for both: five times in nine there is one.
 */
export function comingSplit(
  big: Pick<PlannedNylo, 'id' | 'lane' | 'position'>,
  wave: number,
  inTicks: number,
): PlannedNylo {
  return {
    id: `coming-split-${big.id}`,
    wave,
    lane: big.lane,
    size: 1,
    split: true,
    styles: ['melee'],
    aggressive: false,
    pillar: null,
    age: -inTicks,
    hp: 8,
    position: big.position,
    coming: true,
  };
}

/** What each role reaches for while nothing is due: its own style first. */
const FILL_ORDER: Readonly<Record<NylocasRole, readonly NylocasStyle[]>> = {
  melee: ['melee', 'mage', 'range'],
  range: ['range', 'mage', 'melee'],
  mage: ['mage', 'range', 'melee'],
};

/** What each role fills with, by style. */
const FILL_WEAPONS: Readonly<Record<NylocasRole, Readonly<Record<NylocasStyle, readonly WeaponKey[]>>>> = {
  melee: { melee: ['sulphur', 'scythe'], mage: ['ayak'], range: ['pipe'] },
  range: { range: ['pipe', 'chin'], mage: ['ayak'], melee: ['claws', 'scythe'] },
  mage: { mage: ['ayak', 'barrage'], range: ['pipe'], melee: ['claws', 'scythe'] },
};

export interface PlanRoom {
  /** Everything up and not yet dead, what dying bigs are about to leave (`comingSplit`), and the next wave if it is close (`comingWave`). */
  readonly nylos: readonly PlannedNylo[];
  /** Ones a teammate is about to hit: not to be filled on. */
  readonly taken: ReadonlySet<string>;
  /** The last wave spawned. */
  readonly wave: number;
  /** The waves held up so far, once for each stall. */
  readonly stalls: readonly number[];
  /** The tick the ages are for. */
  readonly tick: number;
  readonly goal: NylocasGoal;
}

/** Whether it goes on its own soon enough that hitting it is wasted. */
export function willExpire(
  nylo: Pick<PlannedNylo, 'age' | 'size' | 'wave' | 'split'>,
  { wave, tick, goal, stalls }: Pick<PlanRoom, 'wave' | 'tick' | 'goal' | 'stalls'>,
): boolean {
  const ticksLeft = EXPLOSION_REMOVAL_AGE[nylo.size] - nylo.age;
  if (wave >= 28) {
    const on = goalStillOn(goal, stalls.length);
    // The wave 28s are gone on tick 276: in time for a 2:55.2, so not worth a hit, but too late for anything quicker.
    return on === '255' ? nylo.wave <= 28 : isGoneInTime(tick + ticksLeft, on);
  }
  // From wave 22 on only the wave 29 check is close: what is gone by then holds nothing up.
  if (wave >= 22) return ticksLeft <= unstalledWaveTick(29) - unstalledWaveTick(wave);
  return ticksLeft <= EXPIRY_TICKS;
}

/** Ticks until an attack at `to` can follow `hit`. */
function freeAfter(hit: Pick<PlannedHit, 'weapon' | 'inTicks' | 'tile'>, to: Coordinate): number {
  return (
    hit.inTicks + Math.max(NYLOCAS_WEAPONS[hit.weapon].speed, Math.ceil(chebyshevDistance(hit.tile, to) / RUN_TILES))
  );
}

export function planHits(agent: PlanAgent, room: PlanRoom): Plan {
  const { first, next } = planBoth(agent, room);
  // The one after cannot come before the first is made and the weapon ready again.
  return first && next
    ? { first, next: { ...next, inTicks: Math.max(next.inTicks, freeAfter(first, next.tile)) } }
    : { first, next };
}

function planBoth(agent: PlanAgent, room: PlanRoom): Plan {
  const floor = floorSteps(agent.tile);
  const isSeenThrough = (nylo: PlannedNylo) =>
    (nylo.seenHp ?? nylo.hp) > 0 && NYLOCAS_CALLS[agent.role].some((call) => call.untilDead && matches(call, nylo));
  const alive = room.nylos.filter((nylo) => (nylo.hp > 0 || isSeenThrough(nylo)) && !agent.locked.has(nylo.id));
  const hit = (nylo: PlannedNylo, weapon: WeaponKey, reach: Reach, call: NylocasCall | null): PlannedHit => {
    const { style } = NYLOCAS_WEAPONS[weapon];
    const isHurt = (other: PlannedNylo) => nyloStyleAtAge(other.styles, other.age + reach.inTicks) === style;
    const then = alive
      // The ten that Shield Bash takes in may be of any style.
      .filter((other) => other.age + reach.inTicks >= 0 && (weapon === 'bulwark' || isHurt(other)))
      .map((other) => ({ ...other, position: positionIn(other, reach.inTicks) }));
    const target = then.find((other) => other.id === nylo.id) ?? nylo;
    return {
      targetId: nylo.id,
      npcIds: areaTargets(weapon, target, reach.tile, then)
        .filter(isHurt)
        .map(({ id }) => id),
      weapon,
      ...reach,
      call,
    };
  };

  /**
   * The Scythe's arc depends on the tile it is swung from, unlike the areas centred on their target. Doubles are both in it
   * only from square in front of the gate: from beside them, or in their row, it takes in one.
   */
  const sweep = (nylo: PlannedNylo, weapon: WeaponKey) =>
    weapon === 'scythe' && nylo.size === 1
      ? { least: 1, takenIn: (at: Reach) => hit(nylo, weapon, at, null).npcIds.length }
      : undefined;

  const calls: PlannedHit[] = [];
  /** By target, how late the swing at a pair may be and still take in both. */
  const pairSlack = new Map<string, number>();
  const called = new Set<string>();
  for (const role of ['melee', 'range', 'mage'] as const) {
    if (role === agent.role) continue;
    for (const call of NYLOCAS_CALLS[role]) {
      for (const nylo of alive) if (matches(call, nylo) && nylo.age < MATE_CALL_AGE) called.add(nylo.id);
    }
  }
  const up = alive.filter(({ age }) => age >= 0);
  const isMeleeFill = (nylo: PlannedNylo) =>
    nylo.size === 1 &&
    nyloStyleAtAge(nylo.styles, nylo.age + agent.cooldown) === 'melee' &&
    !called.has(nylo.id) &&
    !room.taken.has(nylo.id) &&
    !isIgnored(nylo) &&
    nylo.age < EXPLOSION_REMOVAL_AGE[nylo.size] - LEFTOVER_TICKS;
  for (const call of NYLOCAS_CALLS[agent.role]) {
    // Without a prefire's own wave, or the call would change on the tick that comes in.
    const others = call.prefire ? up.filter(({ wave, split }) => split || wave !== call.wave) : up;
    if (call.under !== undefined && others.length >= call.under) continue;
    const { special } = call;
    if (special && (agent.specialEnergy < special.energy || !special.when({ ...room, up }))) continue;
    // The special goes in place of the call it stands before, on both of a pair.
    if (calls.some((one) => one.call?.special && matches(call, { ...one.call, split: false }))) continue;
    if (call.otherwise) {
      const untouched = alive.filter((nylo) => matches(call, nylo) && !agent.spent.get(nylo.id));
      if (untouched.length < 2 || calls.some(({ targetId }) => untouched.some(({ id }) => id === targetId))) continue;
    }
    if (call.withoutFill && up.some((nylo) => isMeleeFill(nylo) && !matches(call, nylo))) continue;
    let best: PlannedHit | null = null;
    for (const nylo of alive) {
      if (!matches(call, nylo) || nylo.age >= CALL_OVER_AGE) continue;
      if (call.hits !== undefined && (agent.spent.get(nylo.id) ?? 0) >= call.hits) continue;
      const earliest = Math.max(agent.cooldown, call.from - nylo.age);
      const takenIn = (reach: Reach) => {
        const ids = hit(nylo, call.weapon, reach, call).npcIds;
        const isSpared = ({ id, split, wave, lane, size }: PlannedNylo) =>
          size === 2 && !split && wave === special?.spares?.wave && lane === special.spares.lane && ids.includes(id);
        return alive.some(isSpared) ? 0 : ids.length;
      };
      const crowd = special ? { least: special.least, takenIn } : sweep(nylo, call.weapon);
      const reach = firstReach(nylo, call.weapon, floor, earliest, call.gate, crowd);
      if (!reach) continue;
      const spare = (call.until ?? Number.POSITIVE_INFINITY) - nylo.age - reach.inTicks;
      if (spare < 0) continue;
      const planned = hit(nylo, call.weapon, reach, call);
      const isPair = alive.some(
        ({ id, ...other }) => id !== nylo.id && planned.npcIds.includes(id) && matches(call, other),
      );
      if (call.until !== undefined && isPair) pairSlack.set(nylo.id, spare);
      if (!best || reach.inTicks < best.inTicks) best = planned;
    }
    if (best) calls.push(best);
  }
  calls.sort((a, b) => a.inTicks - b.inTicks);
  // A prefire, a pair or a call held for a set age is an appointment: nothing is started that would make it late.
  const isPrefire = ({ call, targetId }: PlannedHit) => call?.prefire === true && !agent.spent.get(targetId);
  const latestFor = (one: PlannedHit) =>
    one.inTicks + (isPrefire(one) ? 0 : (pairSlack.get(one.targetId) ?? LATE_TICKS));
  const appointment = calls.find(
    (one) => isPrefire(one) || pairSlack.has(one.targetId) || (one.call !== null && one.call.from >= APPOINTMENT_AGE),
  );
  const latest = appointment ? latestFor(appointment) : 0;
  const due =
    calls[0] && appointment && freeAfter(calls[0], appointment.tile) > latest ? appointment : (calls[0] ?? null);
  const fillBy = due === null ? 0 : latestFor(due);
  const later = calls.find((candidate) => due !== null && candidate.targetId !== due.targetId) ?? null;
  if (due !== null && due.inTicks <= agent.cooldown) return { first: due, next: later };

  // Both of a pair wait for the swing that has both.
  const isCalled = (nylo: PlannedNylo) =>
    calls.some(
      (one) =>
        one.targetId === nylo.id ||
        (pairSlack.has(one.targetId) && one.npcIds.includes(nylo.id)) ||
        (one.call?.gate !== undefined && nylo.size === 1 && !agent.spent.get(nylo.id) && matches(one.call, nylo)),
    );
  const open = alive.filter(
    (nylo) => !nylo.coming && nylo.age >= 0 && !isIgnored(nylo) && !called.has(nylo.id) && !isCalled(nylo),
  );
  const pick = (from: readonly PlannedNylo[]): PlannedHit | null =>
    fillHits(from, agent.tile, agent.cooldown)[0]?.planned ?? null;
  const orderCost = (nylo: PlannedNylo, preference: number): number => {
    if (room.wave < LAST_WAVE) return preference * (room.wave < 20 ? FILL_WORTH.capped : FILL_WORTH.open).otherStyle;
    if (agent.role !== 'melee') return 0;
    return preference * CLEANUP_COST.otherStyle + (nylo.position[1] - NYLOCAS_ROOM.minY) * CLEANUP_COST.north;
  };
  const isQuick = room.wave >= 28 && goalStillOn(room.goal, room.stalls.length) !== '255';
  /** Every hit worth making from `tile` once `cooldown` is up, the best first. */
  const fillHits = (from: readonly PlannedNylo[], tile: Coordinate, cooldown: number) => {
    const hits: { planned: PlannedHit; score: number }[] = [];
    const steps = floorSteps(tile);
    const worth = room.wave < 20 ? FILL_WORTH.capped : FILL_WORTH.open;
    for (const nylo of from) {
      // Under the cap of 12 a big's two splits cost more room than it does: only the calls name the ones to kill.
      if (nylo.size === 2 && room.wave < 20) continue;
      for (const [preference, style] of FILL_ORDER[agent.role].entries()) {
        if (!nylo.styles.includes(style)) continue;
        for (const weapon of FILL_WEAPONS[agent.role][style]) {
          const reach = firstReach(nylo, weapon, steps, cooldown, undefined, sweep(nylo, weapon));
          if (!reach) continue;
          if (due !== null && freeAfter({ weapon, ...reach }, due.tile) > fillBy) continue;
          const planned = hit(nylo, weapon, reach, null);
          const kills = planned.npcIds.reduce((sum, id, place) => {
            const other = from.find((one) => one.id === id);
            return other ? sum + killChance(weapon, other.size, other.hp, place) : sum;
          }, 0);
          // Newest first among equals, as the oldest are the nearest to going on their own.
          const score =
            kills * worth.kill -
            (reach.inTicks - cooldown) * worth.wait -
            NYLOCAS_WEAPONS[weapon].speed * worth.speed -
            orderCost(nylo, preference) -
            nylo.age * 0.05 -
            (isQuick && nylo.wave <= 28 ? EXPIRING_COST : 0) +
            (nylo.size === 2 ? worth.big : 0) +
            (nylo.id === agent.keep ? worth.keep : 0);
          hits.push({ planned, score });
        }
      }
    }
    return hits.sort((a, b) => b.score - a.score);
  };
  const wanted = open.filter((nylo) => !willExpire(nylo, room));
  const fill =
    pick(wanted.filter((nylo) => !room.taken.has(nylo.id))) ??
    // With room for 24, a teammate's target is better hit twice than nothing, and then what would expire.
    (room.wave >= 20
      ? (pick(wanted) ?? pick(open.filter((nylo) => nylo.age < EXPLOSION_REMOVAL_AGE[nylo.size] - LEFTOVER_TICKS)))
      : null);
  if (fill) return { first: fill, next: due };
  // "Always ready to hit the melee": with nothing to hit, the melee waits where a dying big is about to split.
  const ready = agent.role === 'melee' ? pick(alive.filter(({ coming }) => coming)) : null;
  return ready && ready.inTicks > agent.cooldown
    ? { first: { ...ready, ready: true }, next: due }
    : { first: due, next: later };
}
