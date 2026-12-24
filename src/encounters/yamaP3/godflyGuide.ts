import type { ActorId } from '../../core/actors/types';
import { chebyshevDistanceToRect } from '../../core/combat/distance';
import { isObligator } from '../../core/combat/player/obligator';
import { isYamaSnapshot } from '../../core/encounters/snapshot';
import { findPath } from '../../core/pathfinder';
import type { ResolvedYamaAttackPattern } from '../../npcs/yama/timing';
import { isTileInYamaMeleeRange } from '../../npcs/yama/yama';
import type { Coordinate, NpcSnapshot, SimulationState } from '../../types/simulation';
import {
  FIREBALL_EXPLOSION_OFFSET,
  FIREBALL_IMPACT_OFFSET,
  FIREBALL_SET_OFFSETS,
  type FireballAngle,
  getCycleLength,
  getYamaBeatInfo,
  VOID_FLARE_NPC_ID,
  YAMA_FIREBALL_DELAY,
  YAMA_SIZE,
  YAMA_START_POS,
} from './constants';
import { getExplosionTiles, getFireballImpactTiles, isFireballPerfectDodgePosition } from './fireball';
import { isWaveTile } from './waves';

/**
 * The Yama Godfly Guide plugin: which tile or NPC to click, and on which tick, to play RedEyeJedi's
 * Godfly melee method (docs/encounters/yama-godfly-method.md) from wherever the fight stands.
 *
 * It plans afresh from each displayed state, by the rules the encounter itself resolves with: his
 * beats, the waves, the Shadow Crash sets in the air, the player's tile and attack cooldown. Only the
 * tiles stood on during a burst and in the early wave skip are the method's own.
 *
 * Under the Contract of Glyphic Attenuation his beats and bursts are the same but the waves after the
 * first of each group come later and jittered, so their skip is a simpler one of its own.
 *
 * With an Obligator, which attacks every 5 ticks and not the method's 4, a burst has a dodge of its own.
 */
export type GodflyTarget =
  | { readonly kind: 'tile'; readonly tile: Coordinate }
  | { readonly kind: 'npc'; readonly npcId: ActorId };

export interface GodflyCue {
  readonly target: GodflyTarget;
  /** Ticks to wait before the click: 0 is to click while this tick shows, for the next one to act on. */
  readonly ticks: number;
}

/** Not the other contracts, each with a rule the method is not made for: chasing, draining energy, lethal flares. */
const GUIDED_KINDS: readonly string[] = ['yama_p3', 'yama_p3_glyphic'];

const HIT_TILE: Coordinate = [30, 33];
const STEP_BACK_TILE: Coordinate = [30, 35];

/** The method's tiles, each with how much it is passed over for the ones before it. */
const METHOD_TILES: readonly { readonly tile: Coordinate; readonly cost: number }[] = [
  { tile: HIT_TILE, cost: 0 },
  { tile: STEP_BACK_TILE, cost: 0 },
  { tile: [32, 33], cost: 0.2 },
  { tile: [32, 34], cost: 0.2 },
  { tile: [31, 33], cost: 0.3 },
  { tile: [29, 33], cost: 0.3 },
  { tile: [30, 34], cost: 0.3 },
];

type BurstAxis = 'vertical' | 'horizontal';
type BurstTiles = Readonly<Record<BurstAxis, readonly Coordinate[]>>;

/**
 * Where to end each tick of a burst, from 2 ticks after its beat (the first set's aim) to 12 after it
 * (the last tick before the third explodes). Every set explodes one tile beside the player, which with
 * Mark of Darkness up is a perfect dodge.
 */
const BURST_TILES: BurstTiles = {
  vertical: [
    HIT_TILE,
    HIT_TILE,
    HIT_TILE,
    // Under his edge: clicking Yama from here steps out to 31, 33 and hits on the same tick.
    [31, 32],
    [31, 33],
    [32, 34],
    [32, 34],
    [32, 33],
    [32, 33],
    [32, 33],
    [32, 33],
  ],
  horizontal: [
    HIT_TILE,
    HIT_TILE,
    HIT_TILE,
    [30, 34],
    [30, 34],
    [30, 34],
    HIT_TILE,
    [29, 33],
    [29, 33],
    [29, 33],
    [29, 33],
  ],
};
/**
 * The Obligator's. The method's vertical dodge is three clicks on ticks in a row, under his edge and out, for
 * a hit a 5-tick weapon is seldom ready for. This one is chosen for being easier, though it hits a little
 * less: no two clicks in a row, on the horizontal dodge's three tiles.
 */
const OBLIGATOR_BURST_TILES: BurstTiles = {
  vertical: [
    HIT_TILE,
    HIT_TILE,
    HIT_TILE,
    [29, 33],
    [29, 33],
    [30, 34],
    [30, 34],
    [30, 34],
    HIT_TILE,
    HIT_TILE,
    HIT_TILE,
  ],
  horizontal: BURST_TILES.horizontal,
};
/** The solo burst: its opening axis, the NW-SE diagonal, then the other axis. */
const BURST_ANGLES: Readonly<Record<BurstAxis, readonly FireballAngle[]>> = {
  vertical: ['vertical', 'diagonal', 'horizontal'],
  horizontal: ['horizontal', 'diagonal', 'vertical'],
};
const BURST_AXES: readonly BurstAxis[] = ['vertical', 'horizontal'];

/** After a beat: a set is aimed at where the player ended the tick before it starts. */
const AIM_OFFSETS = FIREBALL_SET_OFFSETS.map((offset) => YAMA_FIREBALL_DELAY + offset - 1);
const [FIRST_AIM_OFFSET] = AIM_OFFSETS;
const LAST_AIM_OFFSET = AIM_OFFSETS[AIM_OFFSETS.length - 1];
const LAST_BURST_TILE_OFFSET = FIRST_AIM_OFFSET + BURST_TILES.vertical.length - 1;
/** Both axes hold the hit tile this long, so a plan reaches this far into a burst whose axis is not out yet. */
const AXIS_FREE_OFFSET = 4;

/**
 * The early wave skip after the second crash: where to end his beat and the two ticks after it, going
 * round the wave in a square. The method takes it whether or not an attack is ready on the way.
 */
const EARLY_SKIP_TILES: readonly Coordinate[] = [[32, 34], [32, 33], HIT_TILE];
/** That beat, after the crash's. */
const EARLY_SKIP_BURST_OFFSET = 14;
/** Where the arms of the contract's waves can cross: a column over when only one of them is late. */
const STRAIGHT_SKIP_COLUMNS: readonly number[] = [30, 29, 31];

/** How many clicks ahead to show at most, when they come on ticks in a row. */
const MAX_CUES = 3;

const PLAN_TICKS = 18;
const RECOVERY_PLAN_TICKS = 8;
/** The staff reaches every flare from the step-back tile, 9 tiles from the furthest. */
const FLARE_RANGE = 9;
const FLARE_SIZE = 2;
/** The purging staff's, in ticks. */
const FLARE_CAST_SPEED = 5;

const COST = {
  damage: 1000,
  offBurstTile: 300,
  clickNpc: 1,
  /** A touch more than an NPC, so stepping up beside him to attack is a click on him. */
  clickTile: 1.05,
  hit: -30,
  /**
   * Hitting a tick later costs this, so a ready attack is not held back. Counted from the plan's end, so
   * plans with more hits and fewer do not trade places as the ticks go by.
   */
  hitDelay: 1.5,
  /** Waiting beside him, so the click in comes on the tick the attack is ready. */
  waitInRange: 0.1,
  recoveryTileBase: 0.5,
  recoveryTileDistance: 0.3,
} as const;

/** One line of three fireballs: aimed at `center`, landing and exploding a fixed number of ticks after `startTick`. */
interface CrashSet {
  readonly center: Coordinate;
  readonly angle: FireballAngle;
  readonly startTick: number;
}

interface Burst {
  readonly beat: number;
  readonly tiles: BurstTiles;
  /** Null until its first set is out. */
  readonly axis: BurstAxis | null;
  /** The player has kept to the method's tiles, or still can. */
  readonly onMethod: boolean;
}

type Engaged = 'yama' | 'flare' | null;

const ENGAGED_KEYS = { none: 0, yama: 1, flare: 2 } as const;

interface PlanNode {
  readonly tile: Coordinate;
  readonly nextAttackTick: number;
  readonly engaged: Engaged;
  /** Flares attacked so far in the plan. */
  readonly flares: number;
  readonly cost: number;
  readonly click: GodflyTarget | null;
  readonly previous: PlanNode | null;
}

interface Situation {
  readonly tick: number;
  readonly playerTile: Coordinate;
  readonly nextAttackTick: number;
  readonly engaged: Engaged;
  /** The weapon's own speed: `playerAttackSpeed` is the running cooldown's, which a perfect dodge shortens. */
  readonly attackSpeed: number;
  readonly stepsPerTick: number;
  readonly markTicks: number;
  readonly pattern: ResolvedYamaAttackPattern;
  readonly meleeEnabled: boolean;
  readonly sets: readonly CrashSet[];
  readonly burst: Burst | null;
  /** Where to end each tick of a wave skip, by tick. */
  readonly skipTiles: ReadonlyMap<number, Coordinate>;
  readonly yamaId: ActorId;
  readonly flares: readonly NpcSnapshot[];
  /** From this tick on, flares come before Yama. */
  readonly flaresFromTick: number;
  readonly isWave: (tile: Coordinate, tick: number) => boolean;
}

const sameTile = (a: Coordinate, b: Coordinate): boolean => a[0] === b[0] && a[1] === b[1];
const tileDistance = (a: Coordinate, b: Coordinate): number => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]));
const isUnderYama = ([x, y]: Coordinate): boolean =>
  chebyshevDistanceToRect(x, y, YAMA_START_POS[0], YAMA_START_POS[1], YAMA_SIZE) === 0;
const inMeleeRange = (tile: Coordinate): boolean => isTileInYamaMeleeRange(tile, YAMA_START_POS);

/**
 * The next click, the one after it while the first is due now, and any that follow on ticks in a row;
 * empty when the player is to hold still, with no click in the ticks ahead. Null outside the normal
 * phase 3 fight and the Contract of Glyphic Attenuation, or once either side is dead.
 */
export function yamaGodflyCues(state: SimulationState): readonly GodflyCue[] | null {
  const situation = readSituation(state);
  if (!situation) return null;

  let plan = planClicks(situation, false);
  // Hurt on the way, or left standing off the method's tiles: any tile that is safe will do until he is back.
  if (plan.cost >= COST.offBurstTile || !isMethodTile(plan.tile)) {
    if (canWalkToStepBack(situation)) return [{ target: { kind: 'tile', tile: STEP_BACK_TILE }, ticks: 0 }];
    const recovery = planClicks(situation, true);
    if (recovery.cost < plan.cost || !isMethodTile(plan.tile)) plan = recovery;
  }
  return cuesOf(plan, situation);
}

function readSituation(state: SimulationState): Situation | null {
  const { encounter, currentTick: tick } = state;
  if (!isYamaSnapshot(encounter) || !GUIDED_KINDS.includes(encounter.kind)) return null;
  const yama = state.npcs.find((npc) => npc.role === 'boss' && npc.alive);
  // Freed from his spot by a special, he is no longer where the method's tiles are.
  if (!yama || !state.isAlive || !sameTile(yama.position, YAMA_START_POS)) return null;

  const { attackPattern: pattern, waveConfig } = encounter.state;
  const mechanics = state.mechanicsConfig;
  const liveSets = encounter.visuals.fireballStates.flatMap((set): CrashSet[] =>
    set.active && set.centerPosition && set.angle
      ? [
          {
            center: set.centerPosition,
            angle: set.angle as FireballAngle,
            startTick: tick - set.ticksIntoPhase,
          },
        ]
      : [],
  );
  // An attack in flight counts as the kill, until the cooldown is over and the flare still stands.
  const flares = state.npcs
    .filter(
      (npc) =>
        npc.npcTypeId === VOID_FLARE_NPC_ID &&
        npc.alive &&
        !(npc.id === state.lastAttackTarget && state.playerNextAttackTick > tick),
    )
    .sort((a, b) => (a.despawnTick ?? 0) - (b.despawnTick ?? 0));
  const burst = mechanics.fireballs ? readBurst(state, pattern, liveSets, flares.length > 0) : null;
  const isWave = (tile: Coordinate, onTick: number): boolean =>
    mechanics.waves === true && isWaveTile(tile[0], tile[1], onTick, waveConfig);
  const burstUnderWay = burst?.onMethod && tick >= burst.beat + FIRST_AIM_OFFSET;

  return {
    tick,
    playerTile: state.playerPosition,
    nextAttackTick: state.playerNextAttackTick,
    engaged:
      state.attackTarget === yama.id ? 'yama' : flares.some(({ id }) => id === state.attackTarget) ? 'flare' : null,
    attackSpeed: state.equipmentStats.attackSpeed,
    stepsPerTick: state.isRunEnabled ? 2 : 1,
    markTicks: state.markOfDarknessActive ? state.markOfDarknessTicksRemaining : 0,
    pattern,
    meleeEnabled: mechanics.yamaMelee === true,
    sets: [...liveSets, ...(burst ? comingSets(burst, tick) : [])],
    burst,
    skipTiles: flares.length === 0 ? readWaveSkips(state, pattern, isWave) : new Map(),
    yamaId: yama.id,
    flares,
    flaresFromTick:
      flares.length === 0
        ? Number.POSITIVE_INFINITY
        : burstUnderWay
          ? burst.beat + LAST_BURST_TILE_OFFSET + 1
          : Number.NEGATIVE_INFINITY,
    isWave,
  };
}

/** Worn, or put away for the staff while there are flares to kill. */
export function hasObligator({ playerEquipment, inventory }: SimulationState): boolean {
  return isObligator(playerEquipment.weapon) || inventory.some((item) => isObligator(item?.id));
}

/** The burst whose tiles matter now or next, or null while none is near or every set of the last one is out. */
function readBurst(
  state: SimulationState,
  pattern: ResolvedYamaAttackPattern,
  liveSets: readonly CrashSet[],
  flaresUp: boolean,
): Burst | null {
  const tick = state.currentTick;
  const beat = burstBeatFrom(tick - LAST_BURST_TILE_OFFSET + 1, pattern);
  if (beat === null || beat > tick + PLAN_TICKS) return null;
  const offset = tick - beat;
  const tiles = hasObligator(state) ? OBLIGATOR_BURST_TILES : BURST_TILES;
  if (offset < 0) return flaresUp ? null : { beat, tiles, axis: null, onMethod: true };
  if (crashReplacedByMelee(state, beat)) return null;
  if (offset <= FIRST_AIM_OFFSET) {
    const canStart = tileDistance(state.playerPosition, HIT_TILE) <= 2 * (FIRST_AIM_OFFSET - offset);
    return { beat, tiles, axis: null, onMethod: canStart && !flaresUp };
  }

  const burstSets = liveSets.filter((set) => set.startTick > beat);
  if (burstSets.length === 0) return null;
  const axis = BURST_AXES.find((candidate) =>
    burstSets.every((live) => {
      const index = FIREBALL_SET_OFFSETS.indexOf(live.startTick - beat - YAMA_FIREBALL_DELAY);
      const planned = index === -1 ? null : methodSet(beat, tiles[candidate], candidate, index);
      return planned !== null && planned.angle === live.angle && sameTile(planned.center, live.center);
    }),
  );
  const isAimed = AIM_OFFSETS.includes(offset);
  if (axis && (!isAimed || sameTile(state.playerPosition, burstTile(tiles[axis], offset)))) {
    return { beat, tiles, axis, onMethod: true };
  }
  // With the last set out, what is in the air is all there is: plan around it like any other tick.
  return offset > LAST_AIM_OFFSET ? null : { beat, tiles, axis: null, onMethod: false };
}

/**
 * The tiles to end each tick on through the wave skips ahead and under way, by tick. A skip that can no
 * longer be made is left out, for the plan to find another way past the wave.
 */
function readWaveSkips(
  { currentTick: tick, playerPosition, isRunEnabled, encounter }: SimulationState,
  pattern: ResolvedYamaAttackPattern,
  isWave: Situation['isWave'],
): ReadonlyMap<number, Coordinate> {
  const skips = new Map<number, Coordinate>();
  if (!isRunEnabled) return skips;
  const skipAt = encounter.kind === 'yama_p3_glyphic' ? straightSkip : squareSkip;
  for (
    let beat = Math.max(pattern.beatStartTick, tick - pattern.beatIntervalTicks);
    beat <= tick + PLAN_TICKS;
    beat++
  ) {
    if (!getYamaBeatInfo(beat, pattern).isBeat) continue;
    const tiles = skipAt(beat, pattern, isWave);
    const step = tick - beat;
    if (!tiles || step >= tiles.length - 1) continue;
    const canTake =
      step < 0 ? tileDistance(playerPosition, tiles[0]) <= 2 * -step : sameTile(playerPosition, tiles[step]);
    if (canTake) tiles.forEach((tile, index) => void skips.set(beat + index, tile));
  }
  return skips;
}

/** The method's skip, round the wave after the second crash of his cycle: the one that crosses the hit tile then. */
function squareSkip(
  beat: number,
  pattern: ResolvedYamaAttackPattern,
  isWave: Situation['isWave'],
): readonly Coordinate[] | null {
  const lastStep = EARLY_SKIP_TILES.length - 1;
  const followsCrash = getYamaBeatInfo(beat - EARLY_SKIP_BURST_OFFSET, pattern).isFireballBeat;
  return followsCrash && isWave(HIT_TILE, beat + lastStep) ? EARLY_SKIP_TILES : null;
}

/**
 * The contract's skip, the easiest there is for waves whose arms are late at random: out for the beat on the
 * column where they cross, then one click on Yama straight through. Null on a beat with no wave before the next.
 */
function straightSkip(
  beat: number,
  pattern: ResolvedYamaAttackPattern,
  isWave: Situation['isWave'],
): readonly Coordinate[] | null {
  const nextBeat = beat + pattern.beatIntervalTicks;
  const isClear = (tile: Coordinate, from: number, to: number): boolean => {
    for (let onTick = from; onTick <= to; onTick++) if (isWave(tile, onTick)) return false;
    return true;
  };
  for (const x of STRAIGHT_SKIP_COLUMNS) {
    const outside: Coordinate = [x, STEP_BACK_TILE[1]];
    const inside: Coordinate = [x, HIT_TILE[1]];
    if (isClear(outside, beat + 1, nextBeat)) return null;
    for (let crossing = beat + 1; crossing < nextBeat; crossing++) {
      if (!isClear(outside, beat + 1, crossing) || !isClear(inside, crossing + 1, nextBeat)) continue;
      return [...Array<Coordinate>(crossing - beat).fill(outside), inside];
    }
  }
  return null;
}

/** The first Shadow Crash beat on or after `tick`. */
function burstBeatFrom(tick: number, pattern: ResolvedYamaAttackPattern): number | null {
  const from = Math.max(tick, pattern.beatStartTick);
  for (let candidate = from; candidate < from + getCycleLength(pattern); candidate++) {
    if (getYamaBeatInfo(candidate, pattern).isFireballBeat) return candidate;
  }
  return null;
}

/** A player he melees on a crash beat gets no crash. */
function crashReplacedByMelee(state: SimulationState, beat: number): boolean {
  if (!isYamaSnapshot(state.encounter) || state.mechanicsConfig.yamaMelee !== true) return false;
  if (state.currentTick === beat) return inMeleeRange(state.playerPosition);
  const { lastAttackKind, lastAttackTick } = state.encounter.state;
  return lastAttackKind === 'melee_crush' && lastAttackTick === beat + 1;
}

function burstTile(tiles: readonly Coordinate[], offset: number): Coordinate {
  return tiles[offset - FIRST_AIM_OFFSET];
}

function methodSet(beat: number, tiles: readonly Coordinate[], axis: BurstAxis, index: number): CrashSet {
  return {
    center: burstTile(tiles, AIM_OFFSETS[index]),
    angle: BURST_ANGLES[axis][index],
    startTick: beat + YAMA_FIREBALL_DELAY + FIREBALL_SET_OFFSETS[index],
  };
}

/** The sets still to be aimed, at the tiles the method will be standing on. */
function comingSets({ beat, tiles, axis, onMethod }: Burst, tick: number): CrashSet[] {
  if (!axis || !onMethod) return [];
  return FIREBALL_SET_OFFSETS.map((_, index) => methodSet(beat, tiles[axis], axis, index)).filter(
    (set) => set.startTick > tick,
  );
}

/** The tile the method ends `tick` on, or null when it is free to choose. */
function requiredTile({ burst, skipTiles }: Situation, tick: number): Coordinate | null {
  const skipTile = skipTiles.get(tick);
  if (skipTile) return skipTile;
  if (!burst?.onMethod) return null;
  const offset = tick - burst.beat;
  if (offset < FIRST_AIM_OFFSET || offset > LAST_BURST_TILE_OFFSET) return null;
  return burstTile(burst.tiles[burst.axis ?? 'vertical'], offset);
}

function isMethodTile(tile: Coordinate): boolean {
  return METHOD_TILES.some((method) => sameTile(method.tile, tile));
}

/** What ending `onTick` on `tile` costs in damage: waves, fireballs and explosions hit a tick later, his melee is picked at once. */
function dangerOf(situation: Situation, tile: Coordinate, onTick: number, waveImmune: boolean): number {
  const { sets, pattern, meleeEnabled, isWave } = situation;
  let hits = 0;
  if (!waveImmune && isWave(tile, onTick + 1)) hits += 1;
  for (const { center, angle, startTick } of sets) {
    const age = onTick + 1 - startTick;
    if (age === FIREBALL_IMPACT_OFFSET && getFireballImpactTiles(center, angle).some((hit) => sameTile(hit, tile)))
      hits += 1;
    if (age === FIREBALL_EXPLOSION_OFFSET && getExplosionTiles(center, angle).some((hit) => sameTile(hit, tile)))
      hits += 1;
  }
  if (meleeEnabled && getYamaBeatInfo(onTick, pattern).isBeat && inMeleeRange(tile)) hits += 1;
  return hits * COST.damage;
}

/** Where a click on Yama has the player after one tick, or null from where the method never clicks him. */
function stepTowardYama([x, y]: Coordinate, steps: number): Coordinate | null {
  const [yamaX, yamaY] = YAMA_START_POS;
  const northRow = yamaY + YAMA_SIZE;
  if (x < yamaX || x >= yamaX + YAMA_SIZE || y < northRow - 1) return null;
  return [x, Math.max(northRow, y - steps)];
}

/** The cheapest way through the ticks ahead, as its last node. */
function planClicks(situation: Situation, recovering: boolean): PlanNode {
  const { tick, burst, flares, flaresFromTick, attackSpeed, stepsPerTick, sets, markTicks } = situation;
  let lastTick = tick + (recovering ? RECOVERY_PLAN_TICKS : PLAN_TICKS);
  if (burst?.onMethod && burst.axis === null) {
    lastTick = Math.max(tick + 1, Math.min(lastTick, burst.beat + AXIS_FREE_OFFSET));
  }

  let nodes: PlanNode[] = [
    {
      tile: situation.playerTile,
      nextAttackTick: situation.nextAttackTick,
      engaged: situation.engaged,
      flares: 0,
      cost: 0,
      click: null,
      previous: null,
    },
  ];
  for (let onTick = tick + 1; onTick <= lastTick; onTick++) {
    const reached = new Map<number, PlanNode>();
    const required = requiredTile(situation, onTick);
    const flareTime = onTick >= flaresFromTick;
    // Off the method, the sets still to come land wherever the player is: he waits until they are out.
    const yamaTime = !flareTime && (burst === null || burst.onMethod);
    const dangers = new Map<number, number>();

    for (const node of nodes) {
      const perfectDodge =
        markTicks > onTick - tick &&
        sets.some(
          ({ center, angle, startTick }) =>
            onTick - startTick === FIREBALL_EXPLOSION_OFFSET &&
            isFireballPerfectDodgePosition(node.tile, center, angle),
        );
      const readyTick = perfectDodge && node.nextAttackTick > onTick ? node.nextAttackTick - 1 : node.nextAttackTick;
      const ready = onTick >= readyTick;

      const reach = (tile: Coordinate, engaged: Engaged, click: GodflyTarget | null): void => {
        const tileKey = tile[0] * 256 + tile[1];
        const dangerKey = tileKey * 2 + (perfectDodge ? 1 : 0);
        let danger = dangers.get(dangerKey);
        if (danger === undefined) {
          danger = dangerOf(situation, tile, onTick, perfectDodge);
          dangers.set(dangerKey, danger);
        }
        let cost = node.cost + danger + tileCost(tile, recovering);
        if (required && !sameTile(tile, required)) cost += COST.offBurstTile;
        if (click) cost += click.kind === 'npc' ? COST.clickNpc : COST.clickTile;
        const attacks =
          engaged !== null && ready && (engaged === 'flare' || (inMeleeRange(tile) && !isUnderYama(tile)));
        if (attacks) cost += COST.hit + COST.hitDelay * (onTick - lastTick);
        const killedFlare = attacks && engaged === 'flare';
        const next: PlanNode = {
          tile,
          nextAttackTick: attacks ? onTick + (killedFlare ? FLARE_CAST_SPEED : attackSpeed) : readyTick,
          engaged: killedFlare ? null : engaged,
          flares: node.flares + (killedFlare ? 1 : 0),
          cost,
          click,
          previous: node,
        };
        // Everything the ticks after depend on.
        const cooldown = Math.max(0, next.nextAttackTick - onTick);
        const key = ((tileKey * 32 + cooldown) * 32 + next.flares) * 3 + ENGAGED_KEYS[next.engaged ?? 'none'];
        const best = reached.get(key);
        if (!best || next.cost < best.cost) reached.set(key, next);
      };

      const walking = node.engaged === 'yama' ? stepTowardYama(node.tile, stepsPerTick) : null;
      if (node.engaged === 'yama' && walking && yamaTime) reach(walking, 'yama', null);
      else reach(node.tile, node.engaged === 'flare' ? 'flare' : null, null);

      if (yamaTime && node.engaged !== 'yama') {
        const toward = stepTowardYama(node.tile, stepsPerTick);
        if (toward) reach(toward, 'yama', { kind: 'npc', npcId: situation.yamaId });
      }
      const flare = flareTime && node.engaged !== 'flare' ? flares[node.flares] : undefined;
      if (flare && ready && onTick > (flare.targetableFromTick ?? 0) && flareInRange(node.tile, flare)) {
        reach(node.tile, 'flare', { kind: 'npc', npcId: flare.id });
      }
      for (const tile of clickableTiles(node.tile, stepsPerTick, recovering, required)) {
        reach(tile, null, { kind: 'tile', tile });
      }
    }
    nodes = [...reached.values()];
  }
  return nodes.reduce((best, node) => (node.cost < best.cost ? node : best));
}

function tileCost(tile: Coordinate, recovering: boolean): number {
  const waiting = inMeleeRange(tile) ? COST.waitInRange : 0;
  const method = METHOD_TILES.find((candidate) => sameTile(candidate.tile, tile));
  if (method) return method.cost + waiting;
  return recovering
    ? COST.recoveryTileBase + COST.recoveryTileDistance * tileDistance(tile, STEP_BACK_TILE) + waiting
    : COST.recoveryTileBase + waiting;
}

/** Tiles one tick away worth clicking: the method's, and any not under him while recovering. */
function clickableTiles(
  from: Coordinate,
  steps: number,
  recovering: boolean,
  required: Coordinate | null,
): Coordinate[] {
  const near = (tile: Coordinate) => !sameTile(tile, from) && tileDistance(tile, from) <= steps;
  const tiles = METHOD_TILES.map(({ tile }) => tile).filter(near);
  if (required && near(required) && !tiles.some((tile) => sameTile(tile, required))) tiles.push(required);
  if (!recovering) return tiles;
  for (let x = from[0] - steps; x <= from[0] + steps; x++) {
    for (let y = from[1] - steps; y <= from[1] + steps; y++) {
      const tile: Coordinate = [x, y];
      if (near(tile) && !isUnderYama(tile) && !tiles.some((known) => sameTile(known, tile))) tiles.push(tile);
    }
  }
  return tiles;
}

function flareInRange(tile: Coordinate, flare: NpcSnapshot): boolean {
  return chebyshevDistanceToRect(tile[0], tile[1], flare.position[0], flare.position[1], FLARE_SIZE) <= FLARE_RANGE;
}

/** Too far to step there in one tick, with nothing in the way of a single click on the step-back tile. */
function canWalkToStepBack(situation: Situation): boolean {
  const { playerTile, stepsPerTick, tick } = situation;
  if (tileDistance(playerTile, STEP_BACK_TILE) <= stepsPerTick) return false;
  const path = findPath(playerTile, STEP_BACK_TILE);
  if (path.length === 0) return false;
  for (let step = stepsPerTick, onTick = tick + 1; ; step += stepsPerTick, onTick++) {
    const tile = path[Math.min(step, path.length) - 1];
    if (dangerOf(situation, tile, onTick, false) > 0) return false;
    if (step >= path.length) return true;
  }
}

function cuesOf(plan: PlanNode, { tick, skipTiles }: Situation): GodflyCue[] {
  const path: PlanNode[] = [];
  for (let node: PlanNode | null = plan; node?.previous; node = node.previous) path.unshift(node);
  const clicks = path.flatMap(({ click }, ticks): GodflyCue[] => (click ? [{ target: click, ticks }] : []));
  // Two steps out to a straight skip's column are one walk: click where it ends, not each tick of the way.
  const walk = clicks.findIndex(({ target, ticks }, index) => {
    const next = clicks[index + 1];
    if (target.kind !== 'tile' || next?.target.kind !== 'tile' || next.ticks !== ticks + 1) return false;
    const skipTile = skipTiles.get(tick + next.ticks + 1);
    return !isMethodTile(next.target.tile) && skipTile !== undefined && sameTile(skipTile, next.target.tile);
  });
  if (walk !== -1) clicks.splice(walk, 2, { target: clicks[walk + 1].target, ticks: clicks[walk].ticks });
  const shown = clicks.slice(0, 1);
  for (const click of clicks.slice(1, MAX_CUES)) {
    const before = shown[shown.length - 1];
    const backToBack = click.ticks === before.ticks + 1;
    if (!backToBack && before.ticks !== 0) break;
    shown.push(click);
  }
  return shown;
}
