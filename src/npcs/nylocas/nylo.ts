import { isNpcBound, type NpcActor } from '../../core/actors/NpcActor';
import type { NpcFormulaStats } from '../../core/actors/types';
import { isNpcActionReady, scheduleNpcAction } from '../../core/combat/npcActionClock';
import { type AttackPlan, canNpcAttack, resolveAttackRequest } from '../../core/combat/npcAttackRequest';
import type { NpcAttackRequest, NpcMovementRequest } from '../../core/encounters/types';
import { emitEncounterVisual } from '../../core/events/encounterVisual';
import { canNpcActThisTurn, canReceiveNewAttack } from '../../core/npcDeath';
import { createNpcDefinition, type DefinedNpcActor, type NpcDefinitionContext } from '../../core/npcs';
import type { Coordinate } from '../../types/simulation';
import { actorVisualTarget, npcProjectileSource } from '../projectileCue';
import {
  AGGRESSIVE_ATTACK_RANGE,
  DEATH_REMOVAL_TICKS,
  EXPLOSION_AGE,
  EXPLOSION_REMOVAL_AGE,
  FLICKER_FINAL_AGE,
  FLICKER_MIDDLE_AGE,
  LANE_SPAWNS,
  LAST_FLOOR_TILE,
  NYLOCAS_ATTACK_SPEED,
  NYLOCAS_HP,
  NYLOCAS_MAX_HIT,
  NYLOCAS_NAMES,
  NYLOCAS_PILLARS,
  NYLOCAS_RANGED_PROJECTILES,
  NYLOCAS_SUPPORT_SIZE,
  NYLOCAS_VISUALS,
  type NylocasLane,
  type NylocasStyle,
  nylocasNpcId,
  type PillarKey,
  SUPPORT_HIT_MAX,
} from './constants';

export interface NyloState {
  /** The wave it came in with; a split's is the next wave to spawn when it appeared, as the overlays number them. */
  readonly wave: number;
  readonly lane: NylocasLane;
  readonly split: boolean;
  readonly styles: readonly NylocasStyle[];
  readonly aggressive: boolean;
  /** The one it goes to; null for an aggressive one. */
  readonly pillar: PillarKey | null;
  /** The tick the player attacked it in the wrong style: nothing they launch after that damages it. */
  playerLockTick: number | null;
  /** Where it stood still, the tick before its first swing. */
  arrivedTargetId: string | null;
  /** The tick it stepped out of its lane onto the floor. */
  enteredTick: number | null;
}

export type NyloActor = DefinedNpcActor<NyloState>;

/** Whom an aggressive one fights: the player, or a teammate the encounter plays. */
export interface NyloFightTarget {
  readonly id: string;
  readonly position: Coordinate;
  readonly size: number;
}

export interface NyloConfig {
  /** The Support it attacks, while that stands. */
  readonly support: (key: PillarKey, context: NpcDefinitionContext) => NpcActor | null;
  /** The team member it goes for: an aggressive one from the start, the others once their pillar has fallen. */
  readonly fightTarget: (actor: NyloActor, context: NpcDefinitionContext) => NyloFightTarget | null;
  /** Its attack on a teammate lands: they take no damage, but their Vengeance rebounds it. */
  readonly hitTeammate: (actor: NyloActor, teammateId: string, context: NpcDefinitionContext) => void;
}

/** Its style at `age` ticks after spawning. */
export function nyloStyleAtAge(styles: readonly NylocasStyle[], age: number): NylocasStyle {
  if (styles.length === 1 || age < FLICKER_MIDDLE_AGE) return styles[0];
  return age < FLICKER_FINAL_AGE ? styles[1] : styles[2];
}

export function nyloAge(actor: NpcActor, tick: number): number {
  return tick - (actor.spawnTick ?? 0);
}

export function nyloStyle(actor: NyloActor, tick: number): NylocasStyle {
  return nyloStyleAtAge(actor.state.styles, nyloAge(actor, tick));
}

export function isExploding(actor: NpcActor, tick: number): boolean {
  return actor.alive && nyloAge(actor, tick) >= EXPLOSION_AGE;
}

/** The tick it leaves the room if nobody kills it. */
export function nyloExpiryTick(actor: Pick<NpcActor, 'spawnTick' | 'size'>): number {
  return (actor.spawnTick ?? 0) + EXPLOSION_REMOVAL_AGE[actor.size as 1 | 2];
}

/** The tick it leaves the room, once that is settled: it is dying, or its fuse has run out. */
export function nyloRemovalTick(actor: NpcActor, tick: number): number | null {
  if (actor.death !== undefined) {
    const { killTick } = actor.death;
    if (actor.size === 1) return killTick + DEATH_REMOVAL_TICKS.small;
    const walking = actor.lastStepTick !== undefined && actor.lastStepTick >= killTick - 1;
    return killTick + (walking ? DEATH_REMOVAL_TICKS.bigWalking : DEATH_REMOVAL_TICKS.bigStanding);
  }
  return isExploding(actor, tick) ? nyloExpiryTick(actor) : null;
}

/** Still in its lane, short of the room's floor. */
export function isInLane(actor: Pick<NpcActor, 'position'> & { readonly state: Pick<NyloState, 'lane'> }): boolean {
  const [x, y] = actor.position;
  switch (actor.state.lane) {
    case 'east':
      return x > 37;
    case 'south':
      return y < 19;
    case 'west':
      return x < 26;
  }
}

function distance(a: Coordinate, b: Coordinate): number {
  return Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]));
}

function isSameTile(a: Coordinate, b: Coordinate): boolean {
  return a[0] === b[0] && a[1] === b[1];
}

/**
 * Its next step to `key`: toward the pillar's middle tile, diagonally until level with it and then straight, until it is
 * against the pillar. If the tile it would stop on is `taken` it takes the nearest free one instead, and with none free
 * it shares. Null where it stays. Read off replays: docs/encounters/nylocas-pathing.md.
 */
export function stepToPillar(
  { position, size }: Pick<NpcActor, 'position' | 'size'>,
  key: PillarKey,
  taken: (tile: Coordinate) => boolean = () => false,
): Coordinate | null {
  const pillar = NYLOCAS_PILLARS.find((candidate) => candidate.key === key)!;
  const tiles = size === 1 ? pillar.smallTiles : pillar.bigTiles;
  const isStop = (tile: Coordinate) => tiles.some((stop) => isSameTile(stop, tile));
  // A big, named by its south-west tile, lines up with the last tile it fits on.
  const middle: Coordinate = [
    Math.min(pillar.position[0] + 1, LAST_FLOOR_TILE[0] - size + 1),
    Math.min(pillar.position[1] + 1, LAST_FLOOR_TILE[1] - size + 1),
  ];
  const next = isStop(position) ? position : stepToward(position, middle);
  const nearestOf = (from: readonly Coordinate[]) =>
    from.reduce((best, tile) => (distance(tile, position) < distance(best, position) ? tile : best));
  // Past a corner of the pillar the straight way to its middle is through it.
  const stop = isStop(next) ? next : isInside(next, size, pillar.position) ? nearestOf(tiles) : null;
  if (stop === null) return next;
  const free = taken(stop) ? tiles.filter((tile) => !taken(tile)) : [];
  const goal = free.length > 0 ? nearestOf(free) : stop;
  return isSameTile(goal, position) ? null : stepToward(position, goal);
}

function isInside([x, y]: Coordinate, size: number, [left, bottom]: Coordinate): boolean {
  return x < left + NYLOCAS_SUPPORT_SIZE && x + size > left && y < bottom + NYLOCAS_SUPPORT_SIZE && y + size > bottom;
}

/** A stop another one of its pillar already stands on. */
function isTakenFor(actor: NyloActor, context: NpcDefinitionContext): (tile: Coordinate) => boolean {
  if (actor.state.arrivedTargetId !== null) return () => false;
  const standing = context.world
    .getNpcs()
    .filter(
      (other): other is NyloActor =>
        other !== actor &&
        other.alive &&
        nyloDefinition.isActor(other) &&
        other.state.pillar === actor.state.pillar &&
        other.state.arrivedTargetId !== null,
    );
  return (tile) => standing.some(({ position }) => isSameTile(position, tile));
}

function stepToward([x, y]: Coordinate, [toX, toY]: Coordinate): Coordinate {
  return [x + Math.sign(toX - x), y + Math.sign(toY - y)];
}

/** A step that ends beside `target`'s tile, on a side and not a corner, for a melee one. */
function stepToFight(actor: NyloActor, target: NyloFightTarget): Coordinate | null {
  const next = stepToward(actor.position, target.position);
  const covers = (tile: Coordinate) =>
    target.position[0] >= tile[0] &&
    target.position[0] < tile[0] + actor.size &&
    target.position[1] >= tile[1] &&
    target.position[1] < tile[1] + actor.size;
  if (!covers(next)) return next;
  const beside: Coordinate = [next[0], actor.position[1]];
  return covers(beside) || beside[0] === actor.position[0] ? null : beside;
}

const PLANS: Readonly<Record<NylocasStyle, Omit<AttackPlan, 'maxHit' | 'sourceDeathPolicy' | 'impactDelayTicks'>>> = {
  melee: { formulaStyle: 'melee_stab', damageType: 'melee', attackKind: 'melee_stab' },
  range: { formulaStyle: 'ranged', damageType: 'range', attackKind: 'range_arrow' },
  mage: { formulaStyle: 'magic', damageType: 'magic', attackKind: 'magic_air' },
};

export const nyloDefinition = createNpcDefinition<NyloState, NyloConfig>({
  id: 'tob-nylocas',
  deathPolicy: 'queued',
  deathAnimationAfterStepTicks: 0,
  onDeathAnimation: ({ actor, context }) => {
    emitEncounterVisual(context.tickEvents, {
      animations: [],
      projectiles: [],
      graphics: [
        {
          spotAnimId: NYLOCAS_VISUALS[nyloStyle(actor, context.tick)].deathGraphic,
          target: { kind: 'attached', actorId: actor.id },
          delayCycles: 0,
          height: 0,
        },
      ],
    });
  },
  move: ({ actor, config, context }): NpcMovementRequest[] => {
    const { tick } = context;
    if (!canNpcActThisTurn(actor, tick) || isNpcBound(actor, tick) || isExploding(actor, tick)) return [];
    const walk = (to: Coordinate | null): NpcMovementRequest[] =>
      to === null || (to[0] === actor.position[0] && to[1] === actor.position[1])
        ? []
        : [{ npcId: actor.id, path: [to] }];
    if (isInLane(actor)) {
      const [dx, dy] = LANE_SPAWNS[actor.state.lane].step;
      const next: Coordinate = [actor.position[0] + dx, actor.position[1] + dy];
      if (!isInLane({ position: next, state: actor.state })) actor.state.enteredTick = tick;
      return walk(next);
    }
    const { pillar } = actor.state;
    if (pillar && config.support(pillar, context)) {
      return walk(stepToPillar(actor, pillar, isTakenFor(actor, context)));
    }
    if (isTurningAggressive(actor, tick)) return [];
    const target = config.fightTarget(actor, context);
    if (!target || inFightReach(actor, target, tick)) return [];
    return walk(stepToFight(actor, target));
  },
  tick: ({ actor, config, context }) => {
    const none = { environmentalDamages: [] };
    const { tick } = context;
    if (!canNpcActThisTurn(actor, tick) || isInLane(actor) || isExploding(actor, tick)) return none;
    const { pillar } = actor.state;
    const support = pillar && config.support(pillar, context);
    if (support) {
      if (stepToPillar(actor, pillar, isTakenFor(actor, context))) return none;
      if (!readyToSwing(actor, support.id, tick)) return none;
      return { ...none, npcAttacks: [supportHit(actor, support, context)] };
    }
    if (isTurningAggressive(actor, tick)) return none;
    const target = config.fightTarget(actor, context);
    if (!target || !inFightReach(actor, target, tick) || !readyToSwing(actor, target.id, tick)) return none;
    const player = context.world.getPlayer();
    const style = nyloStyle(actor, tick);
    showAttack(actor, target, style, context);
    // A teammate takes no damage: they are here to clear the room (simulator policy).
    if (player?.id !== target.id) config.hitTeammate(actor, target.id, context);
    if (!player || player.id !== target.id || !canReceiveNewAttack(player)) return none;
    const plan: AttackPlan = {
      ...PLANS[style],
      maxHit: NYLOCAS_MAX_HIT[actor.size as 1 | 2],
      impactDelayTicks: style === 'melee' ? 0 : 1,
      sourceDeathPolicy: 'cancel-before-impact',
    };
    if (!canNpcAttack(actor, player, plan)) return none;
    const attack = resolveAttackRequest({ attacker: actor, target: player, plan, random: context.random });
    return attack ? { ...none, npcAttacks: [attack] } : none;
  },
});

/** An aggressive one stands for a tick once it is on the floor, and goes for a player from the next. */
function isTurningAggressive(actor: NyloActor, tick: number): boolean {
  return actor.state.aggressive && actor.state.enteredTick !== null && tick <= actor.state.enteredTick + 1;
}

function inFightReach(actor: NyloActor, target: NyloFightTarget, tick: number): boolean {
  const [x, y] = actor.position;
  const dx = Math.max(x - target.position[0], 0, target.position[0] - (x + actor.size - 1));
  const dy = Math.max(y - target.position[1], 0, target.position[1] - (y + actor.size - 1));
  if (nyloStyle(actor, tick) === 'melee') return dx + dy === 1;
  return dx + dy > 0 && Math.max(dx, dy) <= AGGRESSIVE_ATTACK_RANGE;
}

/** Never on the turn it arrives, then every {@link NYLOCAS_ATTACK_SPEED} ticks. Spends the swing. */
function readyToSwing(actor: NyloActor, targetId: string, tick: number): boolean {
  if (actor.state.arrivedTargetId !== targetId) {
    actor.state.arrivedTargetId = targetId;
    return false;
  }
  if (!isNpcActionReady(actor.combat, tick)) return false;
  scheduleNpcAction(actor.combat, tick, NYLOCAS_ATTACK_SPEED);
  return true;
}

function supportHit(actor: NyloActor, support: NpcActor, context: NpcDefinitionContext): NpcAttackRequest {
  showAttack(actor, support, nyloStyle(actor, context.tick), context);
  return {
    attackerId: actor.id,
    targetId: support.id,
    style: 'typeless',
    attackKind: 'typeless',
    rolledDamage: Math.floor(context.random() * (SUPPORT_HIT_MAX[actor.size as 1 | 2] + 1)),
    accuracySucceeded: true,
    impactDelayTicks: 0,
    sourceDeathPolicy: 'cancel-before-impact',
  };
}

function showAttack(
  actor: NyloActor,
  target: NyloFightTarget,
  style: NylocasStyle,
  context: NpcDefinitionContext,
): void {
  emitEncounterVisual(context.tickEvents, {
    animations: [{ actorId: actor.id, clipId: 'attack', delayCycles: 0 }],
    projectiles:
      style === 'range'
        ? [
            {
              spotAnimId: NYLOCAS_RANGED_PROJECTILES[actor.size as 1 | 2],
              sourcePosition: npcProjectileSource(actor),
              target: { ...actorVisualTarget(target), position: [...target.position] },
              startDelayCycles: 10,
              endDelayCycles: 30,
              slope: 8,
              startOffset: 0,
              startHeight: 40,
              endHeight: 60,
            },
          ]
        : [],
    graphics: [],
  });
}

/** https://oldschool.runescape.wiki/w/Nylocas_Ischyros: levels and bonuses, the same in all three styles. */
const FORMULA_STATS: Readonly<Record<1 | 2, NpcFormulaStats>> = {
  1: {
    levels: { attack: 200, strength: 160, defence: 1, ranged: 200, magic: 1 },
    offensive: { atk: 0, str: 0, ranged: 0, rangedStr: -15, magic: 1073, magicStr: 928 },
    defensive: { stab: 0, slash: 0, crush: 0, rangedLight: 0, rangedStandard: 0, rangedHeavy: 0, magic: 0 },
    elementalWeakness: { element: 'fire', percent: 15 },
    poisonResistance: 100,
  },
  2: {
    levels: { attack: 250, strength: 230, defence: 20, ranged: 250, magic: 20 },
    offensive: { atk: 0, str: 0, ranged: 0, rangedStr: 0, magic: 500, magicStr: 500 },
    defensive: { stab: 0, slash: 0, crush: 0, rangedLight: 0, rangedStandard: 0, rangedHeavy: 0, magic: 0 },
    elementalWeakness: { element: 'fire', percent: 15 },
    poisonResistance: 100,
  },
};

export function createNylo(options: {
  readonly id: string;
  readonly position: Coordinate;
  readonly size: 1 | 2;
  readonly spawnTick: number;
  readonly state: Omit<NyloState, 'playerLockTick' | 'arrivedTargetId' | 'enteredTick'>;
}): NyloActor {
  const { size, state } = options;
  const [style] = state.styles;
  const hp = NYLOCAS_HP[size];
  return nyloDefinition.createActor(
    {
      id: options.id,
      kind: 'npc',
      role: 'npc',
      archetypeId: NYLOCAS_NAMES[style],
      npcTypeId: nylocasNpcId(style, size, state.aggressive),
      size,
      alive: true,
      position: [...options.position],
      previousPosition: [...options.position],
      facing: 0,
      vitals: { hp, maxHp: hp },
      history: new Map(),
      formulaStats: structuredClone(FORMULA_STATS[size]),
      spawnTick: options.spawnTick,
      // Several share a tile at a pillar, and the replays show them walking through each other.
      passThruNpcs: true,
      blocksNpcMovement: false,
      combat: {
        attackSpeed: NYLOCAS_ATTACK_SPEED,
        attackRange: AGGRESSIVE_ATTACK_RANGE,
        attackStyle: 'typeless',
        nextActionTick: 0,
        targetId: null,
        lastAttackTick: null,
        animations: { idle: null, walk: null, run: null, attack: null, death: null },
      },
    },
    { ...state, playerLockTick: null, arrivedTargetId: null, enteredTick: null },
  );
}

/** Shows its style for `tick`: a flicker changes the NPC it is, keeping its hitpoints and place. */
export function applyNyloStyle(actor: NyloActor, tick: number): void {
  const style = nyloStyle(actor, tick);
  const npcTypeId = nylocasNpcId(style, actor.size as 1 | 2, actor.state.aggressive);
  if (actor.npcTypeId === npcTypeId) return;
  actor.npcTypeId = npcTypeId;
  actor.archetypeId = NYLOCAS_NAMES[style];
}
