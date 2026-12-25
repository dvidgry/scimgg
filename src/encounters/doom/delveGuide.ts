import { isInAttackRange } from '../../core/combat/distance';
import { calculateProjectileEndTime, hitDelayFromEndTime } from '../../core/combat/hitDelay';
import { getProjectileTiming } from '../../core/combat/weaponCombatData';
import { type DoomSnapshot, isDoomSnapshot } from '../../core/encounters/snapshot';
import { playerMoveToNpc } from '../../core/movement';
import {
  DOOM_BURROWED_NPC_ID,
  DOOM_EARTHEN_SHIELD_NPC_ID,
  DOOM_GIANT_MAGIC_LARVA_NPC_ID,
  DOOM_GIANT_RANGE_LARVA_NPC_ID,
  DOOM_MAGIC_LARVA_NPC_ID,
  DOOM_MELEE_LARVA_NPC_ID,
  DOOM_RANGE_LARVA_NPC_ID,
  DOOM_VOLATILE_EARTH_NPC_ID,
} from '../../npcs/doom/actors';
import type { Coordinate, NpcSnapshot, SimulationState } from '../../types/simulation';
import { isCoveredByRock, tileKey } from './arena';
import {
  DOOM_BOSS_ID,
  DOOM_BURROW_TO_DASH_TICKS,
  DOOM_DASH_TO_SLAM_TICKS,
  DOOM_DELVE_8,
  DOOM_QUIET_BEFORE_WAVES_TICKS,
  DOOM_SLAM_TO_DASH_TICKS,
  DOOM_SPAWN_TILE,
} from './constants';
import {
  chooseLure,
  circuitLure,
  DELVE_B,
  DELVE_B1,
  type DoomRun,
  distanceToDoom,
  isUnderDoom,
  type Lure,
  type MoveProblem,
  planMoves,
  rocksAfterRun,
  rocksAfterSlam,
  runDrawnBy,
  runStepsOn,
  runTicks,
  runToEye,
  sameTile,
  startsCircuit,
  stepsFrom,
  tileDistance,
  walkTiles,
} from './delvePlanner';
import type { DoomUpcoming } from './snapshot';

/**
 * The Delve 8 Guide: what to click, and in how many ticks, worked out afresh from the published state every tick.
 * The method and its evidence are in docs/encounters/doom-delve-8-method.md.
 *
 * Every hazard of his is judged on the tile the tick before it ended on, so a tile "on tick n" below is where the
 * player stands as n ends, and is charged with what falls on n + 1.
 */

export type DelveTarget =
  | { readonly kind: 'tile'; readonly tile: Coordinate }
  | { readonly kind: 'npc'; readonly npcId: string };

export interface DelveCue {
  readonly target: DelveTarget;
  /** Ticks until the click is due: 0 is while this tick shows. */
  readonly ticks: number;
  /** Why, in a word or two. */
  readonly label: string;
  /** The weapon to click an NPC with. */
  readonly weapon?: number;
}

// --- Gear ----------------------------------------------------------------------------------------------

interface Weapon {
  readonly id: number;
  readonly name: string;
  readonly range: number;
}
const TWISTED_BOW: Weapon = { id: 20997, name: 'Twisted bow', range: 10 };
const SCORCHING_BOW: Weapon = { id: 29591, name: 'Scorching bow', range: 10 };
const PURGING_STAFF: Weapon = { id: 29594, name: 'Purging staff', range: 10 };
const EMBERLIGHT: Weapon = { id: 29589, name: 'Emberlight', range: 1 };
const NOXIOUS_HALBERD: Weapon = { id: 29796, name: 'Noxious halberd', range: 2 };
const CRYSTAL_HALBERD: Weapon = { id: 23987, name: 'Crystal halberd', range: 2 };
const SCYTHE: Weapon = { id: 22325, name: 'Scythe', range: 1 };

const BOWS = [TWISTED_BOW, SCORCHING_BOW];
const LARVA_WEAPONS = { range: SCORCHING_BOW, magic: PURGING_STAFF, melee: EMBERLIGHT } as const;
/** The halberds first: from two tiles out his tongue never reaches, so the swing is one click with no way back. */
const PUNISH_WEAPONS = [NOXIOUS_HALBERD, CRYSTAL_HALBERD, SCYTHE, EMBERLIGHT];

export const LARVA_STYLE: Readonly<Record<number, keyof typeof LARVA_WEAPONS>> = {
  [DOOM_RANGE_LARVA_NPC_ID]: 'range',
  [DOOM_GIANT_RANGE_LARVA_NPC_ID]: 'range',
  [DOOM_MAGIC_LARVA_NPC_ID]: 'magic',
  [DOOM_GIANT_MAGIC_LARVA_NPC_ID]: 'magic',
  [DOOM_MELEE_LARVA_NPC_ID]: 'melee',
};
const LARVA_LABEL = { range: 'Range', magic: 'Magic', melee: 'Melee' } as const;

// --- Costs ---------------------------------------------------------------------------------------------

/** What a tile costs, in about the hitpoints it takes; one step is worth 1. */
const COST = {
  debris: 40,
  acid: 8,
  tongue: 40,
  trample: 60,
  slam: 50,
  blast: 25,
  wave: 60,
  /** Not standing where the run he draws is the one wanted. */
  lure: 45,
  /** Drawing the right run from a tile the circuit does not mark. */
  offMark: 6,
  outOfRange: 0.6,
  /** Per tile outside where a punish or a bow shot is one click away. */
  spacing: 0.08,
  /** Under him no attack can be made on him. */
  under: 1.5,
  station: 0.25,
  stationDue: 14,
  punishReach: 2,
  /** Not standing where a boulder is wanted as it shatters. */
  boulder: 30,
  /** Per tile too far from B to be on it by the first shatter of a throw. */
  nearB: 0.3,
} as const;
const HORIZON = 14;
/** A walk to an NPC is taken as it comes only if nothing on the way costs more than a stray step. */
const SAFE_WALK_COST = 4;
const COMFORT: readonly [number, number] = [2, 7];
const BOW_REACH = 9;

/**
 * A punish brings his next turn 6 ticks after the swing. Swung a tick sooner than this, a Rock Throw then would
 * shatter, and switch prayers off, on the very tick the last orb of the throw before lands.
 */
const PUNISH_AFTER_CHARGE_TICKS = 2;
/** A charge with this long left is restarted before anything else: a cooldown, a flight and a step or two. */
const CHARGE_URGENT_TICKS = 9;

/** The shield is up by the first wave with a tick in hand: as the wave lands, its cover is a tick old. */
const SHIELD_RISES_BEFORE_WAVE = 2;
/** Beside the second node by this long before the first wave: the shot at it, its flight and the shield's rise. */
const WAIT_AT_NODE_TICKS = 7;
/** A walk shorter than this would leave the last waves uncovered. */
const SHIELD_WALK = 8;
/** A larva this near his centre blows up on him (100 to the shield) and not on the player. */
const LARVA_IN_REACH = 3;
const EYE_BEFORE_RUN = 3;
/** From a throw to the tick before its first shatter a player runs 10 tiles; this leaves a tick in hand. */
const B_REACH = 8;

// --- The situation ---------------------------------------------------------------------------------------

interface Situation {
  readonly state: SimulationState;
  readonly tick: number;
  readonly tile: Coordinate;
  readonly stepsPerTick: number;
  readonly doom: NpcSnapshot;
  readonly corner: Coordinate;
  readonly snapshot: DoomSnapshot;
  readonly upcoming: DoomUpcoming;
  readonly rocks: ReadonlySet<string>;
  readonly acid: ReadonlySet<string>;
  readonly boulders: BoulderPlan;
  readonly burrow: BurrowPlan | null;
  readonly volley: Volley | null;
  readonly engagement: Engagement | null;
  /** What to attack instead when the engagement is a larva that cannot be reached safely. */
  readonly instead: Engagement | null;
}

interface Engagement {
  readonly npc: NpcSnapshot;
  readonly weapon: Weapon;
  readonly label: string;
  /** The first tick the attack is wanted on. */
  readonly from: number;
  /** Fires whatever the cooldown. */
  readonly ignoresCooldown: boolean;
}

const wields = (state: SimulationState, weapon: Weapon): boolean => state.playerEquipment.weapon === weapon.id;
const carries = (state: SimulationState, weapon: Weapon): boolean =>
  wields(state, weapon) || state.inventory.some((item) => item?.id === weapon.id);

const centreOf = ([x, y]: Readonly<Coordinate>): Coordinate => [x + 2, y + 2];

/**
 * The clicks ahead: null when the guide has nothing to say (another encounter, a finished run, a loadout with no bow
 * for him), an empty list for "wait", otherwise the next click and, where it is already certain, the one after.
 */
export function doomDelveCues(state: SimulationState): readonly DelveCue[] | null {
  const situation = readSituation(state);
  if (situation === null) return null;
  if (situation === 'arrival') return arrivalCues(state);
  return cuesOf(situation);
}

/** Where the guide's plan wants the player, for Learn mode to judge by. */
export interface DelvePlan {
  /** The tiles his rocks in the air are to be drawn to, in order. */
  readonly boulders: readonly { readonly tile: Coordinate; readonly mark: 'B' | 'B1' }[];
  /** The lure for his next eye: `mark` is its circuit tile's name, and `byTick` the last tick that counts. */
  readonly lure: BurrowPlan['lure'];
}

export function doomDelvePlan(state: SimulationState): DelvePlan | null {
  const situation = readSituation(state);
  if (situation === null || situation === 'arrival') return null;
  return { boulders: [...situation.boulders.stands.values()], lure: situation.burrow?.lure ?? null };
}

/** Before he appears there is only the acid of the delves before, which burns from then on. */
function arrivalCues({ encounter, playerPosition, currentTick }: SimulationState): readonly DelveCue[] {
  if (!isDoomSnapshot(encounter)) return [];
  const acid = new Set(encounter.visuals.acid.map(([x, y]) => tileKey(x, y)));
  const { tiles } = planMoves({
    from: playerPosition,
    tick: currentTick,
    ticks: 3,
    stepsPerTick: 2,
    blocked: new Set(),
    cost: (tile) =>
      (acid.has(tileKey(tile[0], tile[1])) ? COST.acid : 0) +
      (distanceToDoom(tile, DOOM_SPAWN_TILE) <= 1 ? COST.tongue : 0),
  });
  const end = tiles[tiles.length - 1];
  return sameTile(end, playerPosition)
    ? []
    : [{ target: { kind: 'tile', tile: end }, ticks: 0, label: 'Off the acid' }];
}

function readSituation(state: SimulationState): Situation | 'arrival' | null {
  const { encounter } = state;
  if (!isDoomSnapshot(encounter) || !state.isAlive || state.introActive) return null;
  const { upcoming } = encounter.visuals;
  if (!upcoming || !BOWS.some((bow) => carries(state, bow))) return null;
  if (encounter.state.stage === 'arrival') return 'arrival';
  const doom = state.npcs.find(({ id }) => id === DOOM_BOSS_ID);
  if (encounter.state.stage !== 'fight' || !doom?.alive) return null;

  const base = {
    state,
    tick: state.currentTick,
    tile: state.playerPosition,
    stepsPerTick: state.isRunEnabled && state.runEnergy.energy > 0 ? 2 : 1,
    doom,
    corner: doom.position,
    snapshot: encounter,
    upcoming,
    rocks: new Set(encounter.visuals.rocks.map(([x, y]) => tileKey(x, y))),
    acid: new Set(encounter.visuals.acid.map(([x, y]) => tileKey(x, y))),
  };
  const burrow = readBurrow(base);
  const volley = readVolley(base);
  const boulders = readBoulders(base);
  const instead = chooseEngagement({ ...base, volley, boulders });
  const larva = instead?.label === 'Punish' ? null : dueLarva(base);
  return { ...base, boulders, burrow, volley, engagement: larva ?? instead, instead: larva ? instead : null };
}

type Base = Omit<Situation, 'boulders' | 'burrow' | 'volley' | 'engagement' | 'instead'>;

// --- The boulders ----------------------------------------------------------------------------------------

interface BoulderPlan {
  /** Where to end the tick before each shatter: a rock lands on the tile the player is on as it shatters. */
  readonly stands: ReadonlyMap<number, { readonly tile: Coordinate; readonly mark: 'B' | 'B1' }>;
  /** A rock of the circuit is still to be placed, so the next throw will want the player on B or B1. */
  readonly wanted: Coordinate | null;
}

/** His next boulders go on B, then B1, while he stands where the circuit starts, in a bow's reach of B, and they are not up. */
function readBoulders({ upcoming, corner, snapshot, rocks }: Base): BoulderPlan {
  const stands = new Map<number, { tile: Coordinate; mark: 'B' | 'B1' }>();
  if (
    snapshot.state.phase !== 'normal' ||
    upcoming.waves.length > 0 ||
    !startsCircuit(corner) ||
    distanceToDoom(DELVE_B, corner) > BOW_REACH
  )
    return { stands, wanted: null };
  const { debris } = snapshot.visuals;
  // The first tile each rock marks is its own.
  const landing = new Set(
    debris
      .filter(({ landTick }, index) => debris.findIndex((mark) => mark.landTick === landTick) === index)
      .map(({ tile: [x, y] }) => tileKey(x, y)),
  );
  const missing = [['B', DELVE_B] as const, ['B1', DELVE_B1] as const].filter(
    ([, [x, y]]) => !rocks.has(tileKey(x, y)) && !landing.has(tileKey(x, y)),
  );
  for (const [index, shatter] of upcoming.shatters.entries()) {
    const next = missing[index];
    if (next) stands.set(shatter - 1, { tile: next[1], mark: next[0] });
  }
  return { stands, wanted: missing[0]?.[1] ?? null };
}

// --- The burrow ------------------------------------------------------------------------------------------

interface BurrowPlan {
  /** The run under way or next. Null until his eye is out and no lure was found. */
  readonly run: { readonly path: DoomRun; readonly startTick: number; readonly slamTick: number } | null;
  /** The rocks standing as that run's slam lands; `parked`: one of them is under his centre. */
  readonly rocksAtSlam: ReadonlySet<string>;
  readonly parked: boolean;
  /** Where to stand for the next eye, and the last tick that counts. */
  readonly lure: (Lure & { readonly corner: Coordinate; readonly byTick: number; readonly centre: Coordinate }) | null;
}

function readBurrow(base: Base): BurrowPlan | null {
  const { upcoming, tick, corner, tile, snapshot, acid } = base;
  if (snapshot.state.phase !== 'burrow') return null;
  const standing = new Set(base.rocks);
  for (const [x, y] of upcoming.fallingRocks) standing.add(tileKey(x, y));

  const lureFor = (from: Coordinate, rocks: ReadonlySet<string>, runTick: number, runsLeft: number) => {
    // The eye goes by where the player stood as its tick began.
    const byTick = runTick - EYE_BEFORE_RUN - 1;
    const search = { corner: from, from: tile, rocks, avoid: acid, ticks: byTick - tick, runsLeft };
    const lure = circuitLure(search) ?? chooseLure(search);
    return lure ? { ...lure, corner: from, byTick, centre: runDrawnBy(from, lure.tile).centre } : null;
  };

  const { eye } = snapshot.visuals;
  if (eye === null && upcoming.slamTick === null) {
    const { nextRunTick } = upcoming;
    if (nextRunTick === null) return { run: null, rocksAtSlam: standing, parked: false, lure: null };
    const lure = lureFor(corner, standing, nextRunTick, upcoming.runsLeft);
    if (!lure) return { run: null, rocksAtSlam: standing, parked: false, lure: null };
    const path = runDrawnBy(corner, lure.tile);
    const left = rocksAfterRun(path, standing);
    return {
      run: { path, startTick: nextRunTick, slamTick: nextRunTick + runTicks(path) + DOOM_DASH_TO_SLAM_TICKS },
      rocksAtSlam: left,
      parked: lure.parks,
      lure,
    };
  }

  // The eye is out, he is on his way, or his slam is to come: the next lure is for the run after this one.
  const path: DoomRun = eye ? runToEye(corner, eye) : { path: [], centre: centreOf(corner) };
  const startTick = upcoming.nextRunTick ?? tick + 1;
  const slamTick = upcoming.slamTick ?? startTick + runTicks(path) + DOOM_DASH_TO_SLAM_TICKS;
  const left = rocksAfterRun(path, standing);
  // Before the run starts it is still counted among those to come.
  const after = upcoming.runsLeft - (upcoming.nextRunTick === null ? 0 : 1);
  const nextCorner: Coordinate = [path.centre[0] - 2, path.centre[1] - 2];
  return {
    run: { path, startTick, slamTick },
    rocksAtSlam: left,
    parked: left.has(tileKey(path.centre[0], path.centre[1])),
    lure:
      after > 0
        ? lureFor(nextCorner, rocksAfterSlam(path.centre, left), slamTick + DOOM_SLAM_TO_DASH_TICKS, after)
        : null,
  };
}

// --- The shockwaves --------------------------------------------------------------------------------------

interface Volley {
  readonly waves: ReadonlySet<number>;
  readonly lastWave: number;
  /** The first node to attack, the one the shield walks to; null once it is attacked. */
  readonly destination: NpcSnapshot | null;
  /** The second, where the shield rises; null once it is attacked. */
  readonly spawn: NpcSnapshot | null;
  /** The tick to attack the second on. */
  readonly spawnShotTick: number;
  /** Where the shield rises. */
  readonly station: Coordinate | null;
  /** The shield's south-west tile by tick, while it covers. */
  readonly shield: ReadonlyMap<number, Coordinate>;
}

function readVolley(base: Base): Volley | null {
  const { upcoming, state, tick } = base;
  const [firstWave] = upcoming.waves;
  if (firstWave === undefined) return null;
  const nodes = state.npcs.filter(
    ({ npcTypeId, alive, untargetable }) => npcTypeId === DOOM_VOLATILE_EARTH_NPC_ID && alive && !untargetable,
  );
  const shield = state.npcs.find(({ npcTypeId, alive }) => npcTypeId === DOOM_EARTHEN_SHIELD_NPC_ID && alive);
  const lastWave = upcoming.waves[upcoming.waves.length - 1];
  const volley = { waves: new Set(upcoming.waves), lastWave, shield: shieldPath(shield, upcoming, tick) };
  const none = { ...volley, destination: null, spawn: null, spawnShotTick: 0, station: null };
  if (shield) return none;
  // Both attacked: it is about to rise, or, that late in the volley, has gone.
  if (upcoming.earthAttacked.length > 1)
    return { ...none, station: upcoming.waves.length === DOOM_DELVE_8.shockwaves ? upcoming.earthAttacked[1] : null };

  const pair = chooseNodes(base, nodes);
  if (!pair) return none;
  const { destination, spawn, walk } = pair;
  const early = walk >= SHIELD_WALK ? SHIELD_RISES_BEFORE_WAVE : 1;
  // It rises the tick after the shot on it lands.
  const spawnShotTick = firstWave - early - 1 - shotDelay(state, 1);
  return { ...volley, destination, spawn, spawnShotTick, station: spawn.position };
}

/** Ticks from a shot with the bow in hand to its hit. */
function shotDelay({ playerEquipment }: SimulationState, distance: number): number {
  const timing = getProjectileTiming(playerEquipment.weapon) ?? getProjectileTiming(TWISTED_BOW.id);
  return timing ? hitDelayFromEndTime(calculateProjectileEndTime(timing, distance)) : 2;
}

function shieldPath(
  shield: NpcSnapshot | undefined,
  { earthAttacked }: DoomUpcoming,
  tick: number,
): ReadonlyMap<number, Coordinate> {
  const path = new Map<number, Coordinate>();
  const [destination] = earthAttacked;
  if (!shield || !destination) return path;
  let [x, y] = shield.position;
  const arrived = x + 1 === destination[0] && y + 1 === destination[1];
  if (arrived && sameTile(shield.position, shield.previousPosition)) return path;
  for (let onTick = tick; ; onTick++) {
    path.set(onTick, [x, y]);
    const dx = Math.sign(destination[0] - x - 1);
    const dy = Math.sign(destination[1] - y - 1);
    if (dx === 0 && dy === 0) return path;
    x += dx;
    y += dy;
  }
}

function chooseNodes(
  { upcoming, tick, tile, corner, rocks, acid, stepsPerTick }: Base,
  nodes: readonly NpcSnapshot[],
): { readonly destination: NpcSnapshot | null; readonly spawn: NpcSnapshot; readonly walk: number } | null {
  const [attacked] = upcoming.earthAttacked;
  const ends = attacked ? [{ npc: null, at: attacked }] : nodes.map((npc) => ({ npc, at: npc.position }));
  const steps = stepsFrom(tile, rocks);
  const places = new Map(
    nodes.map(({ id, position: [x, y] }) => {
      // The best tile beside it to wait on. Not its own: from there it cannot be attacked.
      let nearest = Number.POSITIVE_INFINITY;
      let cost = Number.POSITIVE_INFINITY;
      for (let dx = -1; dx <= 1; dx++)
        for (let dy = -1; dy <= 1; dy++) {
          if (dx === 0 && dy === 0) continue;
          const away = steps([x + dx, y + dy]);
          const total = away + (acid.has(tileKey(x + dx, y + dy)) ? 12 : 0);
          if (total >= cost) continue;
          cost = total;
          nearest = away;
        }
      return [id, { nearest, cost }];
    }),
  );
  let best: { destination: NpcSnapshot | null; spawn: NpcSnapshot; walk: number } | null = null;
  let lowest = Number.POSITIVE_INFINITY;
  for (const { npc, at } of ends) {
    const toShoot = npc ? Math.max(0, tileDistance(tile, at) - BOW_REACH) * 3 : 0;
    for (const spawn of nodes) {
      if (sameTile(spawn.position, at)) continue;
      const place = places.get(spawn.id);
      if (!place || place.cost === Number.POSITIVE_INFINITY) continue;
      const walk = tileDistance(spawn.position, at);
      const score =
        Math.max(0, SHIELD_WALK - walk) * 12 +
        toShoot +
        place.cost * 1.5 +
        // One that cannot be reached in time is no use, whatever else it has.
        Math.max(0, Math.ceil(place.nearest / stepsPerTick) - (upcoming.waves[0] - WAIT_AT_NODE_TICKS - tick)) * 20 +
        // His last turns before the waves come with the player waiting at it: out of the tongue's reach, in the bow's.
        (distanceToDoom(spawn.position, corner) <= 2 ? 40 : 0) +
        Math.max(0, distanceToDoom(spawn.position, corner) - BOW_REACH) * 2 +
        rocksInWay(spawn.position, at, rocks);
      if (score >= lowest) continue;
      lowest = score;
      best = { destination: npc, spawn, walk };
    }
  }
  return best;
}

function rocksInWay(from: Readonly<Coordinate>, to: Readonly<Coordinate>, rocks: ReadonlySet<string>): number {
  let [x, y] = from;
  let count = 0;
  for (;;) {
    if (rocks.has(tileKey(x, y))) count++;
    const dx = Math.sign(to[0] - x);
    const dy = Math.sign(to[1] - y);
    if (dx === 0 && dy === 0) return count;
    x += dx;
    y += dy;
  }
}

// --- What to attack --------------------------------------------------------------------------------------

function chooseEngagement(
  situation: Base & { readonly volley: Volley | null; readonly boulders: BoulderPlan },
): Engagement | null {
  const { state, tick, doom, snapshot, upcoming, volley, boulders } = situation;
  const { charge, phase } = snapshot.state;
  const now = tick + 1;

  if (charge?.kind === 'melee') {
    const weapon = PUNISH_WEAPONS.find((punish) => carries(state, punish));
    // Swung this tick: it lands on the next, and ends the charge.
    const swung =
      PUNISH_WEAPONS.some((punish) => wields(state, punish)) &&
      state.playerNextAttackTick === tick + state.playerAttackSpeed;
    if (weapon && !swung && now < charge.fireTick)
      return {
        npc: doom,
        weapon,
        label: 'Punish',
        // Both boulders first: he can be reached from B1 with ticks to spare before the beam.
        from: Math.max(
          charge.startTick + PUNISH_AFTER_CHARGE_TICKS,
          ...[...boulders.stands.keys()].map((at) => at + 1),
        ),
        ignoresCooldown: true,
      };
    // Nothing shot at him lands for anything until it has.
    if (now < charge.fireTick) return null;
  }

  if (volley?.destination) {
    const bow = bowInHand(state);
    if (bow) return { npc: volley.destination, weapon: bow, label: '1st earth', from: now, ignoresCooldown: true };
  }
  if (volley?.spawn && !volley.destination && volley.spawnShotTick <= now) {
    const bow = bowInHand(state);
    if (bow) return { npc: volley.spawn, weapon: bow, label: '2nd earth', from: now, ignoresCooldown: true };
  }

  if (phase === 'burrow' && doom.npcTypeId !== DOOM_BURROWED_NPC_ID) {
    // No attack starts on him until his burrowed form, and any click made before it is dropped.
    const form = upcoming.nextRunTick === null ? null : upcoming.nextRunTick - DOOM_BURROW_TO_DASH_TICKS;
    const bow = BOWS.find((candidate) => carries(state, candidate));
    return form !== null && bow
      ? { npc: doom, weapon: bow, label: bow.name, from: Math.max(now, form + 1), ignoresCooldown: false }
      : null;
  }
  const bow =
    phase === 'shield'
      ? carries(state, SCORCHING_BOW)
        ? SCORCHING_BOW
        : undefined
      : BOWS.find((candidate) => carries(state, candidate));
  if (!bow) return null;
  return {
    npc: doom,
    weapon: bow,
    label: phase === 'shield' ? 'Break shield' : bow.name,
    from: now,
    ignoresCooldown: false,
  };
}

/** The larva to kill now: the nearest to his centre, unless his charge has to be restarted first. */
function dueLarva({ state, corner, tick, snapshot, upcoming }: Base): Engagement | null {
  const { charge, phase } = snapshot.state;
  const now = tick + 1;
  if (charge !== null && charge.fireTick - now <= CHARGE_URGENT_TICKS) return null;
  const dying = new Set(upcoming.dyingLarvae);
  let best: Engagement | null = null;
  let nearest = Number.POSITIVE_INFINITY;
  for (const npc of state.npcs) {
    const style = LARVA_STYLE[npc.npcTypeId];
    if (!style || !npc.alive || dying.has(npc.id)) continue;
    const weapon = LARVA_WEAPONS[style];
    if (!carries(state, weapon)) continue;
    // Going up to one costs the time his runs need, and a small one's heal is not worth it.
    if (phase === 'burrow' && style === 'melee') continue;
    const distance = tileDistance(npc.position, centreOf(corner));
    if (distance >= nearest) continue;
    // In his shield they are let in, to blow up on it.
    if (npc.size === 1 && phase === 'shield' && distance > LARVA_IN_REACH) continue;
    nearest = distance;
    best = { npc, weapon, label: LARVA_LABEL[style], from: now, ignoresCooldown: true };
  }
  return best;
}

/** Either bow takes a node, and changing bows for it would only cost a click. */
function bowInHand(state: SimulationState): Weapon | undefined {
  return BOWS.find((bow) => wields(state, bow)) ?? BOWS.find((bow) => carries(state, bow));
}

// --- Where to stand --------------------------------------------------------------------------------------

function moveProblem(situation: Situation, from = situation.tile, tick = situation.tick): MoveProblem {
  const { state, corner, snapshot, upcoming, rocks, acid, burrow, volley, boulders, doom, stepsPerTick, engagement } =
    situation;
  const { visuals } = snapshot;
  const { charge, phase } = snapshot.state;

  // Each rock's own tile, the one the player stood on as it shattered, is the first it marks: a rock stands there
  // from the landing on.
  const rises = new Map<string, number>();
  const seen = new Set<number>();
  for (const { tile, landTick } of visuals.debris) {
    if (!seen.has(landTick)) rises.set(tileKey(tile[0], tile[1]), landTick);
    seen.add(landTick);
  }
  const debris = new Map<string, Set<number>>();
  for (const { tile, landTick } of visuals.debris) {
    const key = tileKey(tile[0], tile[1]);
    const lands = debris.get(key) ?? new Set();
    lands.add(landTick);
    debris.set(key, lands);
  }
  const blocked = new Set(rocks);
  for (const [x, y] of upcoming.fallingRocks) blocked.add(tileKey(x, y));

  const dying = new Set(upcoming.dyingLarvae);
  const blasts = state.npcs
    .filter(({ id }) => dying.has(id))
    .map(({ position: [x, y], size }) => ({ minX: x - 1, minY: y - 1, maxX: x + size, maxY: y + size }))
    .filter(({ minX, minY, maxX, maxY }) => {
      const [bx, by] = corner;
      return maxX < bx || minX > bx + 4 || maxY < by || minY > by + 4;
    });

  // Charging, he attacks nobody until the beam; in the shield and the burrow not at all.
  const nextTurn = phase === 'normal' && charge === null ? (doom.attackTimer?.nextAttackTick ?? null) : null;
  // Before a volley he falls quiet, and he attacks again the tick after its last wave.
  const [firstWave] = upcoming.waves;
  const quietFrom = firstWave === undefined ? Number.POSITIVE_INFINITY : firstWave - DOOM_QUIET_BEFORE_WAVES_TICKS;
  const mayAttack = (onTick: number): boolean => {
    if (nextTurn === null) return false;
    const from = volley && onTick >= quietFrom ? volley.lastWave + 1 : nextTurn;
    return onTick >= from && (onTick - from) % DOOM_DELVE_8.attackSpeed === 0;
  };
  const burrowed = phase === 'burrow';
  const trampled = (tile: Coordinate, onTick: number): boolean => {
    const run = burrow?.run;
    if (!run || onTick < run.startTick) return false;
    return runStepsOn(run.path, onTick - run.startTick).some((step) => isUnderDoom(tile, step));
  };
  const lureRuns = new Map<string, boolean>();
  const drawsLure = (tile: Coordinate): boolean => {
    const lure = burrow?.lure;
    if (!lure) return true;
    const key = tileKey(tile[0], tile[1]);
    let draws = lureRuns.get(key);
    if (draws === undefined) {
      draws = sameTile(runDrawnBy(lure.corner, tile).centre, lure.centre);
      lureRuns.set(key, draws);
    }
    return draws;
  };
  const exposed = new Map<string, boolean>();
  const slammed = (tile: Coordinate): boolean => {
    const run = burrow?.run;
    if (!run || burrow.parked) return false;
    const key = tileKey(tile[0], tile[1]);
    let open = exposed.get(key);
    if (open === undefined) {
      open = !isCoveredByRock(run.path.centre, tile, burrow.rocksAtSlam);
      exposed.set(key, open);
    }
    return open;
  };

  const punishing = engagement?.label === 'Punish' ? engagement.weapon.range : null;
  const punishFrom = Math.max(Number.NEGATIVE_INFINITY, ...boulders.stands.keys());
  const cost = (tile: Coordinate, onTick: number, key = tileKey(tile[0], tile[1])): number => {
    const next = onTick + 1;
    const away = distanceToDoom(tile, corner);
    let total = 0;
    if (debris.get(key)?.has(next) || onTick >= (rises.get(key) ?? Number.POSITIVE_INFINITY)) total += COST.debris;
    if (acid.has(key)) total += COST.acid;
    if (away <= 1 && mayAttack(next)) total += COST.tongue;
    if (
      blasts.some(
        ({ minX, minY, maxX, maxY }) => tile[0] >= minX && tile[0] <= maxX && tile[1] >= minY && tile[1] <= maxY,
      )
    )
      total += COST.blast;
    if (burrowed && burrow) {
      if (trampled(tile, next)) total += COST.trample;
      if (burrow.run?.slamTick === next && slammed(tile)) total += COST.slam;
      if (burrow.lure?.byTick === onTick) {
        if (!drawsLure(tile)) total += COST.lure;
        else if (burrow.lure.marked?.every((at) => !sameTile(at, tile))) total += COST.offMark;
      }
      // The bow has to reach him wherever the run leaves him, to restart his charge.
      const [endX, endY] = burrow.run?.path.centre ?? centreOf(corner);
      const reach = distanceToDoom(tile, onTick < (burrow.run?.startTick ?? 0) ? corner : [endX - 2, endY - 2]);
      if (reach === 0) total += COST.under;
      return total + Math.max(0, reach - BOW_REACH) * COST.outOfRange;
    }
    if (away === 0) total += COST.under;
    const stand = boulders.stands.get(onTick);
    if (stand && !sameTile(tile, stand.tile)) total += COST.boulder;
    if (boulders.wanted && upcoming.shatters.length === 0)
      total += Math.max(0, tileDistance(tile, boulders.wanted) - B_REACH) * COST.nearB;
    if (punishing !== null && onTick <= punishFrom) return total;
    if (punishing !== null) return total + Math.max(0, away - punishing) * COST.punishReach;
    if (volley?.station && volley.shield.size === 0) {
      const off = Math.max(0, tileDistance(tile, volley.station) - 1);
      // On the node itself no shot can be taken at it.
      const on = sameTile(tile, volley.station) && volley.spawn ? 1 : 0;
      total += (off + on) * (volley.spawn && onTick < volley.spawnShotTick - 1 ? COST.station : COST.stationDue);
    }
    if (away > BOW_REACH) total += (away - BOW_REACH) * COST.outOfRange;
    const [near, far] = COMFORT;
    return total + Math.max(0, near - away, away - far) * COST.spacing;
  };

  return {
    from,
    tick,
    ticks: HORIZON,
    stepsPerTick,
    blocked,
    cost,
    ...(volley && volley.shield.size > 0
      ? {
          cover: {
            under: ([x, y]: Coordinate, onTick: number) => {
              const at = volley.shield.get(onTick);
              return at !== undefined && x >= at[0] && x <= at[0] + 2 && y >= at[1] && y <= at[1] + 2;
            },
            waves: volley.waves,
            waveCost: COST.wave,
          },
        }
      : {}),
  };
}

// --- From the plan to clicks -----------------------------------------------------------------------------

function cuesOf(situation: Situation): readonly DelveCue[] {
  const { state, tick, tile, engagement, stepsPerTick, instead } = situation;
  const problem = moveProblem(situation);
  const plan = planMoves(problem);
  const moves = plan.tiles.findIndex((at, index) => index > 0 && !sameTile(at, plan.tiles[index - 1]));

  const attack = engagement ? attackCue(situation, engagement) : null;
  const walk = engagement ? walkToTarget(engagement, tile, stepsPerTick) : [];
  // Out of reach, the click on the target walks there itself, if nothing lies in the way.
  const approach =
    engagement !== null &&
    engagement.from <= tick + 1 &&
    walk.length > 0 &&
    walk.length <= 4 &&
    // Out from under the earthen shield is never worth a shot.
    !problem.cover &&
    // A larva steps too, which can leave the player where they are.
    problem.cost(tile, tick + 1) <= SAFE_WALK_COST &&
    walk.every((at, index) => problem.cost(at, tick + 1 + index) <= SAFE_WALK_COST) &&
    planMoves({ ...problem, from: walk[walk.length - 1], tick: tick + walk.length }).cost <= plan.cost + SAFE_WALK_COST;
  if (approach) return attack ? [attack] : [];
  if (instead && walk.length > 0) return cuesOf({ ...situation, engagement: instead, instead: null });

  if (moves === 1) {
    const [cue, arrives] = walkCue(situation, plan.tiles, problem);
    return attack ? [cue, { ...attack, ticks: Math.max(attack.ticks, arrives) }] : [cue];
  }
  const nextMove: DelveCue | null =
    moves === -1 ? null : { ...walkCue(situation, plan.tiles, problem, moves)[0], ticks: moves - 1 };
  if (attack && walk.length === 0) {
    const fires = Math.max(tick + 1 + attack.ticks, engagement?.ignoresCooldown ? 0 : state.playerNextAttackTick);
    // A shot the next step would call off is no use.
    if (!nextMove || fires < tick + 1 + nextMove.ticks) return nextMove ? [attack, nextMove] : [attack];
  }
  return nextMove ? [nextMove] : [];
}

/** Where the engine's walk to the target ends each tick, up to the first tile the weapon reaches from. */
function walkToTarget({ npc, weapon }: Engagement, from: Coordinate, stepsPerTick: number): Coordinate[] {
  const tiles: Coordinate[] = [];
  let at = from;
  while (tiles.length < 6 && (isOn(at, npc) || !isInAttackRange(at, npc.position, npc.size, weapon.range, true))) {
    const { position } = playerMoveToNpc(at, npc.position, npc.size, stepsPerTick === 2);
    if (sameTile(position, at)) break;
    tiles.push(position);
    at = position;
  }
  return tiles;
}

const isOn = ([x, y]: Coordinate, { position, size }: NpcSnapshot): boolean =>
  x >= position[0] && x < position[0] + size && y >= position[1] && y < position[1] + size;

/** The click on the target, unless the player is already attacking it with the right weapon. */
function attackCue({ state, tick }: Situation, engagement: Engagement): DelveCue | null {
  const { npc, weapon, label, from } = engagement;
  const attacking = state.attackTarget === npc.id && wields(state, weapon);
  // The attack was ready and did not come: a sip or a switch called it off.
  const calledOff = attacking && state.playerNextAttackTick >= 0 && state.playerNextAttackTick < tick;
  if (attacking && !calledOff) return null;
  return { target: { kind: 'npc', npcId: npc.id }, ticks: Math.max(0, from - tick - 1), label, weapon: weapon.id };
}

/**
 * The click that makes the plan's next walk, and the ticks until it is done. One click where the game's own route to
 * its end is as good; otherwise as far along as it is.
 */
function walkCue(
  situation: Situation,
  tiles: readonly Coordinate[],
  problem: MoveProblem,
  first = 1,
): readonly [DelveCue, number] {
  const { tick, stepsPerTick } = situation;
  let last = first;
  while (last + 1 < tiles.length && !sameTile(tiles[last + 1], tiles[last])) last++;
  const start = tiles[first - 1];
  // His run breaks rocks as it goes, which would turn a walk under way through the gap, and under him.
  const run = situation.burrow?.run;
  const running = run && tick < run.startTick + runTicks(run.path) ? run.startTick : Number.POSITIVE_INFINITY;
  for (let end = last; end > first; end--) {
    if (tick + end >= running) continue;
    const walked = walkTiles(start, tiles[end], stepsPerTick);
    if (walked.length !== end - first + 1) continue;
    const planned = tiles.slice(first, end + 1);
    const costOf = (path: readonly Coordinate[]) =>
      path.reduce((sum, at, index) => sum + problem.cost(at, tick + first + index), 0);
    if (costOf(walked) <= costOf(planned) + 1 && !problem.cover) {
      return [tileCue(tiles[end], situation, tick + end), end];
    }
  }
  return [tileCue(tiles[first], situation, tick + first), first];
}

function tileCue(tile: Coordinate, situation: Situation, onTick: number): DelveCue {
  return { target: { kind: 'tile', tile }, ticks: 0, label: reasonFor(situation, onTick, tile) };
}

function reasonFor(
  { boulders, burrow, volley, engagement, snapshot, tick }: Situation,
  onTick: number,
  tile: Coordinate,
): string {
  for (const [by, stand] of boulders.stands) {
    if (onTick <= by) return sameTile(tile, stand.tile) ? `${stand.mark}: boulder here` : `To ${stand.mark}`;
  }
  if (burrow) {
    const lureReason = ({ mark, parks }: Lure) => {
      const why = parks ? 'Lure on rock' : 'Lure';
      return mark ? `${mark}: ${why.toLowerCase()}` : why;
    };
    const { run, lure, parked } = burrow;
    if (lure && onTick <= lure.byTick && (!run || lure.byTick < run.startTick)) return lureReason(lure);
    if (run && tick < run.startTick + runTicks(run.path)) return 'Out of his way';
    if (run && !parked && tick < run.slamTick) return 'Behind rock';
    return lure ? lureReason(lure) : 'Move';
  }
  if (volley && volley.shield.size > 0) return 'Under shield';
  if (snapshot.visuals.debris.some(({ landTick }) => landTick > tick)) return 'Dodge';
  if (engagement?.label === 'Punish') return 'Punish';
  if (volley?.station) return 'To 2nd earth';
  return 'Step';
}
