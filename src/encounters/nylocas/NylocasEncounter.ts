import { z } from 'zod';
import type { NpcActor } from '../../core/actors/NpcActor';
import type { PlayerActor } from '../../core/actors/PlayerActor';
import type { ArenaConfig } from '../../core/arena/ArenaConfig';
import type { DamageType } from '../../core/combat/attackTypes';
import {
  SPELLBOOK_SWAP_ATTACK_DELAY_TICKS,
  SPELLBOOK_SWAP_TICKS,
  updateLunar,
  VENGEANCE_COOLDOWN_TICKS,
  VENGEANCE_OTHER_SPOTANIM_ID,
  vengeanceDamage,
} from '../../core/combat/lunarSpells';
import { RECOIL_DELAY_TICKS } from '../../core/combat/recoil';
import { getPlayerEffectiveCombatParams } from '../../core/combat/weaponCombatData';
import { exactBearing } from '../../core/coordinates';
import { ACTIVE_ENCOUNTER_OUTCOME, type EncounterOutcome } from '../../core/encounters/outcome';
import type { EncounterSnapshot } from '../../core/encounters/snapshot';
import type {
  Encounter,
  EncounterContext,
  EncounterEngineRules,
  EncounterPlayerAttackStartedInfo,
  EncounterTickResult,
  EnvironmentalDamage,
  NpcAttackRequest,
} from '../../core/encounters/types';
import { emitEncounterVisual } from '../../core/events/encounterVisual';
import { NpcDefinitionCollection, type NpcDefinitionContext } from '../../core/npcs';
import { mulberry32 } from '../../core/rng';
import { thrallDefinition } from '../../core/thralls/thrall';
import { tickSpecialAttack } from '../../core/timers';
import {
  EXPLOSION_AGE,
  EXPLOSION_MAX_HIT,
  EXPLOSION_RADIUS,
  NYLOCAS_MAX_HIT,
  NYLOCAS_PILLARS,
  NYLOCAS_STYLES,
  NYLOCAS_VISUALS,
  type NylocasStyle,
  type PillarKey,
  SPLIT_OFFSETS,
  SUPPORT_COLLAPSE_MAX_HIT,
} from '../../npcs/nylocas/constants';
import {
  applyNyloStyle,
  createNylo,
  isInLane,
  type NyloActor,
  type NyloFightTarget,
  nyloAge,
  nyloDefinition,
  nyloRemovalTick,
  nyloStyle,
  nyloStyleAtAge,
} from '../../npcs/nylocas/nylo';
import { createSupport, supportDefinition, supportId } from '../../npcs/nylocas/support';
import type { Coordinate, MechanicsConfig } from '../../types/simulation';
import { nylocasArena } from './arena';
import { NYLOCAS_WEAPONS } from './arsenal';
import { type BotActor, botDefinition, botId, createBot, LUNAR_ROLES, rollBotHits } from './bots';
import { emitBotAttack, emitBotVengeance } from './botVisuals';
import { NYLOCAS_CALLS, type NylocasCall } from './calls';
import { CHARGE_AFTER, type NylocasCast, planCast } from './casts';
import { isRoomFloor, NYLOCAS_KIND, NYLOCAS_PLAYER_START, NYLOCAS_VICTORY_DELAY_TICKS } from './constants';
import {
  buildNylocasControls,
  NYLOCAS_BOTS_KEY,
  NYLOCAS_ROLE_KEY,
  NYLOCAS_ROLES,
  NYLOCAS_START_WAVE_KEY,
  type NylocasRole,
  readNylocasGoal,
  readNylocasRole,
  readNylocasStartWave,
} from './controls';
import { DEFAULT_NYLOCAS_GOAL, type NylocasGoal } from './goals';
import { pillarFor } from './pillarPaths';
import {
  areaTargets,
  comingSplit,
  comingWave,
  footprintDistance,
  type Plan,
  type PlannedNylo,
  type PlanRoom,
  planHits,
  positionIn,
  runToward,
  willExpire,
} from './planner';
import type { NylocasMark, NylocasNextCall, NylocasPublicState } from './snapshot';
import {
  advanceWaveClock,
  bossSpawnTick,
  capBeforeWave,
  NYLOCAS_WAVES,
  openWaveClock,
  splitWave,
  type WaveClock,
  waveSpawnTile,
} from './waves';

const BOT_STREAM_SALT = 0x0b075a17;
const SPLIT_STREAM_SALT = 0x5b117a5e;
/** How far ahead the plan looks for the next wave. */
const COMING_WAVE_TICKS = 12;
/** A call is missed once its Nylocas is this much older than it could first be hit in the room. */
const CALL_LATE_AGE = 16;
/** Enough to kill whoever is standing: the wiki's "losing all four kills the team". */
const ALL_PILLARS_DAMAGE = 999;

const seedsSchema = z.object({ encounterSeed: z.number().int().min(0).max(0xffffffff) }).strict();

export interface NylocasEncounterOptions {
  /** Bots play all three roles, the player's too. For measuring the calls over whole rooms. */
  readonly botsPlayEveryRole: boolean;
}

function hitStyle(style: DamageType): NylocasStyle | null {
  if (style === 'magic') return 'mage';
  return style === 'melee' || style === 'range' ? style : null;
}

/** A planned hit in words, read off the Nylocas it is on. */
function describeHit(planned: Plan['first'], nylos: readonly PlannedNylo[]): NylocasNextCall | null {
  const target = planned && nylos.find(({ id }) => id === planned.targetId);
  if (!planned || !target) return null;
  const { wave, lane, size, split, styles } = target;
  return {
    weapon: planned.weapon,
    ticks: planned.inTicks,
    wave,
    lane,
    size,
    split,
    flicker: new Set(styles).size > 1,
    targets: planned.npcIds.length,
    called: planned.call !== null,
    ...(planned.call?.special?.why ? { why: planned.call.special.why } : {}),
    ...(planned.call?.fullSwitch ? { fullSwitch: true } : {}),
    // Its age is that of the tick planned for, the next one.
    ...(planned.ready ? { dropsIn: 1 - target.age } : {}),
    stand: planned.tile,
  };
}

/** The trio Nylocas waves: docs/encounters/nylocas-facts-spec.md. The boss after them is not part of it. */
export class NylocasEncounter implements Encounter {
  readonly kind = NYLOCAS_KIND;
  readonly runStartMechanicsKeys = [NYLOCAS_ROLE_KEY, NYLOCAS_START_WAVE_KEY, NYLOCAS_BOTS_KEY] as const;

  private readonly options: NylocasEncounterOptions;
  private encounterSeed: number;
  private random!: () => number;
  private botRandom!: () => number;
  private splitRandom!: () => number;
  private role: NylocasRole = 'melee';
  private startWave = 1;
  private goal: NylocasGoal = DEFAULT_NYLOCAS_GOAL;
  private botRoles: readonly NylocasRole[] = [];
  private clock: WaveClock = openWaveClock(1);
  private nextId = 0;
  private alive = 0;
  private outcome: EncounterOutcome = ACTIVE_ENCOUNTER_OUTCOME;
  private fallen: PillarKey[] = [];
  /** Whom each one that fights the team is after. */
  private fightTargets = new Map<string, string>();
  private playerNextAttackTick = 0;
  private playerSpent = new Map<string, number>();
  private playerPlan: Plan = { first: null, next: null };
  private marks: readonly NylocasMark[] = [];
  private nowCall: NylocasNextCall | null = null;
  private nextCall: NylocasNextCall | null = null;
  private cast: NylocasCast | null = null;
  private vengeanceTargets: readonly string[] = [];
  private rebounds: NpcAttackRequest[] = [];
  private vengedByPlayer: string | null = null;
  private botStates: NylocasPublicState['bots'] = [];
  private callResults = new Map<NylocasCall, 'hit' | 'missed'>();
  private npcDefinitions: NpcDefinitionCollection;

  constructor(options: Partial<NylocasEncounterOptions> = {}, encounterSeed = Math.floor(Math.random() * 0x100000000)) {
    this.options = { botsPlayEveryRole: false, ...options };
    this.encounterSeed = encounterSeed >>> 0;
    this.npcDefinitions = this.createNpcDefinitions();
    this.openRun();
  }

  configureRunStart(mechanics: Readonly<Partial<MechanicsConfig>>): void {
    this.role = readNylocasRole(mechanics);
    this.startWave = readNylocasStartWave(mechanics);
    this.goal = readNylocasGoal(mechanics);
    this.botRoles = this.options.botsPlayEveryRole
      ? NYLOCAS_ROLES
      : mechanics[NYLOCAS_BOTS_KEY] === false
        ? []
        : NYLOCAS_ROLES.filter((role) => role !== this.role);
    this.clock = openWaveClock(this.startWave);
  }

  getDefaultPlayerStart(): Coordinate {
    return [...NYLOCAS_PLAYER_START];
  }

  getIntroConfig(): null {
    return null;
  }

  createNpcs(): NpcActor[] {
    return NYLOCAS_PILLARS.map(createSupport);
  }

  reset(seeds?: Record<string, unknown>): void {
    this.encounterSeed = seedsSchema.parse(
      seeds ?? { encounterSeed: Math.floor(Math.random() * 0x100000000) },
    ).encounterSeed;
    this.npcDefinitions = this.createNpcDefinitions();
    this.openRun();
  }

  getSeeds(): { encounterSeed: number } {
    return { encounterSeed: this.encounterSeed };
  }

  getNpcDefinitions(): NpcDefinitionCollection {
    return this.npcDefinitions;
  }

  resolveHazards(): EnvironmentalDamage[] {
    return [];
  }

  prepareNpcBand(ctx: EncounterContext): void {
    for (const nylo of this.nylos(ctx)) if (nylo.alive) applyNyloStyle(nylo, ctx.tick);
  }

  removeNpcIfDue(actor: NpcActor, ctx: EncounterContext): void {
    if (!nyloDefinition.isActor(actor)) return;
    if (nyloRemovalTick(actor, ctx.tick) !== ctx.tick) return;
    ctx.despawnNpc(actor.id);
    this.fightTargets.delete(actor.id);
    if (actor.size === 2) this.spawnSplits(actor, ctx);
  }

  processNpcTick(actor: NpcActor, ctx: EncounterContext): EncounterTickResult {
    if (nyloDefinition.isActor(actor) && actor.alive && nyloAge(actor, ctx.tick) === EXPLOSION_AGE) {
      return { environmentalDamages: this.explode(actor, ctx) };
    }
    return this.npcDefinitions.tick(actor, this.toDefinitionContext(ctx));
  }

  completeNpcBand(ctx: EncounterContext, mechanics: Readonly<Partial<MechanicsConfig>>): EnvironmentalDamage[] {
    this.goal = readNylocasGoal(mechanics);
    const damages = this.resolveFallenPillars(ctx);
    const nylos = this.nylos(ctx);
    this.alive = nylos.length;
    const { clock, spawn } = advanceWaveClock(this.clock, ctx.tick, this.alive);
    this.clock = clock;
    if (spawn !== null) this.spawnWave(spawn, ctx);
    for (const role of this.botRoles) {
      const id = botId(role);
      if (!ctx.world.getNpc(id)) ctx.spawnNpc(createBot(role));
    }
    this.castVengeance(ctx);
    this.runBots(ctx);
    if (this.clock.nextCheckTick === null && this.alive === 0 && this.outcome.phase === 'active') {
      this.outcome = {
        phase: 'resolving',
        decisiveTick: ctx.tick,
        completionTick: ctx.tick + NYLOCAS_VICTORY_DELAY_TICKS,
        primaryActorId: supportId('northEast'),
        completionActorIds: [],
      };
    }
    return damages;
  }

  processPostTick(ctx: EncounterContext): EnvironmentalDamage[] {
    if (this.outcome.phase === 'resolving' && ctx.tick >= this.outcome.completionTick) {
      this.outcome = { ...this.outcome, phase: 'victory' };
    }
    const player = ctx.world.getPlayer();
    this.recordMissedCalls(ctx);
    this.holdForSwap(player, ctx.tick);
    const nylos = this.plannedNylos(ctx, ctx.tick + 1, ctx.world.getPlayer()?.id);
    this.playerPlan =
      player && !this.options.botsPlayEveryRole ? this.planForPlayer(player, nylos, ctx) : { first: null, next: null };
    this.nowCall = describeHit(this.playerPlan.first, nylos);
    this.nextCall = describeHit(this.playerPlan.next, nylos);
    this.marks = this.createMarks(ctx);
    this.cast = player && !this.options.botsPlayEveryRole ? this.castForPlayer(player, ctx) : null;
    return [];
  }

  getVengeanceTargets(): readonly string[] {
    return this.vengeanceTargets;
  }

  receiveVengeance(targetId: string): void {
    this.vengedByPlayer = targetId;
  }

  onPlayerAttackStarted(info: EncounterPlayerAttackStartedInfo, { world }: { world: EncounterContext['world'] }): void {
    if (info.via) return;
    const player = world.getPlayer();
    const nylo = world.getNpc(info.targetId);
    if (!player || !nylo || !nyloDefinition.isActor(nylo)) return;
    this.playerNextAttackTick = info.tick + getPlayerEffectiveCombatParams(player).attackSpeed;
    this.playerSpent.set(nylo.id, (this.playerSpent.get(nylo.id) ?? 0) + 1);
    // Only its target is locked by the wrong style, not the others an area takes in (simulator policy).
    if (hitStyle(info.attackType) !== nyloStyle(nylo, info.tick)) {
      nylo.state.playerLockTick ??= info.tick;
      return;
    }
    const call = this.callOn(nylo);
    if (call && !this.callResults.has(call)) this.callResults.set(call, 'hit');
  }

  getEngineRules(): EncounterEngineRules {
    return {
      // An attack counts in the style its target had as it was launched.
      resolveTargetHitDamage: ({ target, style, damage, launchTick }) => ({
        kind: 'damage',
        damage: nyloDefinition.isActor(target) && this.isImmune(target, style, launchTick, true) ? 0 : damage,
      }),
      resolveCreditedTargetHits: true,
    };
  }

  getSnapshot(): EncounterSnapshot {
    const results = [...this.callResults.values()];
    const state: NylocasPublicState = {
      role: this.role,
      goal: this.goal,
      wave: this.clock.wave,
      alive: this.alive,
      cap: capBeforeWave(this.clock.wave + 1),
      nextCheckTick: this.clock.nextCheckTick,
      stalls: this.clock.stalls,
      bossTick:
        this.startWave === 1 && this.outcome.phase !== 'active' ? bossSpawnTick(this.outcome.decisiveTick) : null,
      calls: {
        hit: results.filter((result) => result === 'hit').length,
        missed: results.filter((result) => result === 'missed').length,
      },
      marks: this.marks,
      now: this.nowCall,
      next: this.nextCall,
      cast: this.cast,
      bots: this.botStates,
    };
    return { kind: NYLOCAS_KIND, state, visuals: {} };
  }

  getOutcome(): EncounterOutcome {
    return this.outcome;
  }

  getDefaultMechanicsConfig(): Partial<MechanicsConfig> {
    return buildNylocasControls().defaultMechanicsConfig;
  }

  getArenaConfig(): ArenaConfig {
    return nylocasArena();
  }

  getNpcDamageSourceLabel(): string {
    return 'Nylocas';
  }

  private openRun(): void {
    this.random = mulberry32(this.encounterSeed);
    this.botRandom = mulberry32((this.encounterSeed ^ BOT_STREAM_SALT) >>> 0);
    this.splitRandom = mulberry32((this.encounterSeed ^ SPLIT_STREAM_SALT) >>> 0);
    this.clock = openWaveClock(this.startWave);
    this.nextId = 0;
    this.alive = 0;
    this.outcome = ACTIVE_ENCOUNTER_OUTCOME;
    this.fallen = [];
    this.fightTargets = new Map();
    this.playerNextAttackTick = 0;
    this.playerSpent = new Map();
    this.playerPlan = { first: null, next: null };
    this.marks = [];
    this.nowCall = null;
    this.nextCall = null;
    this.cast = null;
    this.vengeanceTargets = [];
    this.rebounds = [];
    this.vengedByPlayer = null;
    this.botStates = [];
    this.callResults = new Map();
  }

  private nylos(ctx: Pick<EncounterContext, 'world'>): NyloActor[] {
    return ctx.world.getNpcs().filter((npc) => nyloDefinition.isActor(npc));
  }

  private bots(ctx: Pick<EncounterContext, 'world'>): BotActor[] {
    return ctx.world.getOwnedNpcs().filter((npc) => botDefinition.isActor(npc));
  }

  private spawnWave(wave: number, ctx: EncounterContext): void {
    for (const nylo of NYLOCAS_WAVES[wave - 1]) {
      const { lane, slot, size, styles, aggressive } = nylo;
      this.addNylo(ctx, waveSpawnTile(wave, nylo), size, {
        wave,
        lane,
        split: false,
        styles,
        aggressive,
        pillar: pillarFor(wave, lane, slot),
      });
    }
  }

  private spawnSplits(big: NyloActor, ctx: EncounterContext): void {
    const draw = <T>(from: readonly T[]): T => from[Math.floor(this.splitRandom() * from.length)];
    // One left in its lane stays on the big's own tiles; in the room, on the floor.
    const tiles = SPLIT_OFFSETS.map(([dx, dy]): Coordinate => [big.position[0] + dx, big.position[1] + dy]).filter(
      (tile) =>
        isInLane(big)
          ? tile[0] >= big.position[0] && tile[0] <= big.position[0] + 1 && tile[1] <= big.position[1] + 1
          : isRoomFloor(tile),
    );
    for (let split = 0; split < 2; split++) {
      this.addNylo(ctx, draw(tiles.length > 0 ? tiles : [big.position]), 1, {
        wave: splitWave(this.clock.wave),
        lane: big.state.lane,
        split: true,
        styles: [draw(NYLOCAS_STYLES)],
        aggressive: false,
        pillar: draw(NYLOCAS_PILLARS).key,
      });
    }
  }

  private addNylo(
    ctx: EncounterContext,
    position: Coordinate,
    size: 1 | 2,
    state: Parameters<typeof createNylo>[0]['state'],
  ): void {
    ctx.spawnNpc(createNylo({ id: `nylo-${this.nextId++}`, position, size, spawnTick: ctx.tick, state }));
    this.alive += 1;
  }

  private explode(nylo: NyloActor, ctx: EncounterContext): EnvironmentalDamage[] {
    nylo.untargetable = true;
    emitEncounterVisual(ctx.tickEvents, {
      animations: [{ actorId: nylo.id, clipId: 'explode', delayCycles: 0 }],
      projectiles: [],
      graphics: [
        {
          spotAnimId: NYLOCAS_VISUALS[nyloStyle(nylo, ctx.tick)].explodeGraphic,
          target: { kind: 'attached', actorId: nylo.id },
          delayCycles: 0,
          height: 0,
        },
      ],
    });
    if (footprintDistance(nylo, ctx.playerPos) > EXPLOSION_RADIUS) return [];
    return [this.roomDamage('NylocasExplosion', EXPLOSION_MAX_HIT[nylo.size as 1 | 2])];
  }

  private roomDamage(source: string, max: number): EnvironmentalDamage {
    return { baseDamage: Math.floor(this.random() * (max + 1)), attackType: 'typeless', source };
  }

  private resolveFallenPillars(ctx: EncounterContext): EnvironmentalDamage[] {
    const fallen = this.fallen;
    this.fallen = [];
    if (fallen.length === 0) return [];
    if (NYLOCAS_PILLARS.every(({ key }) => !this.support(key, ctx))) {
      return [{ baseDamage: ALL_PILLARS_DAMAGE, attackType: 'typeless', source: 'NylocasPillars' }];
    }
    return fallen.map(() => this.roomDamage('NylocasPillar', SUPPORT_COLLAPSE_MAX_HIT));
  }

  private support(key: PillarKey, { world }: Pick<EncounterContext, 'world'>): NpcActor | null {
    const support = world.getNpc(supportId(key));
    return support?.alive ? support : null;
  }

  private fightTarget(nylo: NyloActor, ctx: NpcDefinitionContext): NyloFightTarget | null {
    const player = ctx.world.getPlayer();
    const team: NyloFightTarget[] = [...(player?.alive ? [player] : []), ...this.bots(ctx)];
    if (team.length === 0) return null;
    const current = team.find(({ id }) => id === this.fightTargets.get(nylo.id));
    if (current) return current;
    const chosen = team[Math.floor(this.random() * team.length)];
    this.fightTargets.set(nylo.id, chosen.id);
    return chosen;
  }

  private isImmune(nylo: NyloActor, style: DamageType, launchTick: number, byPlayer: boolean): boolean {
    if (nylo.untargetable) return true;
    // Vengeance and a recoil ring rebound damage in no style, and the method counts on it (simulator policy).
    if (style === 'typeless') return false;
    if (hitStyle(style) !== nyloStyleAtAge(nylo.state.styles, launchTick - (nylo.spawnTick ?? 0))) return true;
    return byPlayer && nylo.state.playerLockTick !== null && launchTick > nylo.state.playerLockTick;
  }

  /** How far the waves are on `tick`, and what they are played for. */
  private pace(tick: number): Pick<PlanRoom, 'wave' | 'stalls' | 'tick' | 'goal'> {
    return { wave: this.clock.wave, stalls: this.clock.stalls.map(({ wave }) => wave), tick, goal: this.goal };
  }

  /** The room as the planner reads it on `tick`, for `attackerId`. */
  private plannedNylos(
    ctx: Pick<EncounterContext, 'world' | 'tick'>,
    tick: number,
    attackerId: string | undefined,
  ): PlannedNylo[] {
    const incoming = new Map<string, number>();
    const own = new Map<string, number>();
    for (const hit of ctx.world.pendingHits) {
      const target = ctx.world.getNpc(hit.targetId);
      if (!target || !nyloDefinition.isActor(target)) continue;
      const byPlayer = ctx.world.getPlayer()?.id === hit.sourceId;
      if (this.isImmune(target, hit.style, hit.launchTick, byPlayer)) continue;
      incoming.set(target.id, (incoming.get(target.id) ?? 0) + hit.rolledDamage);
      if (hit.sourceId === attackerId) own.set(target.id, (own.get(target.id) ?? 0) + hit.rolledDamage);
    }
    const pillarOf = ({ state }: NyloActor) => (state.pillar && this.support(state.pillar, ctx) ? state.pillar : null);
    const nylos = this.nylos(ctx)
      .filter((nylo) => nylo.alive && !nylo.untargetable)
      .map(
        (nylo): PlannedNylo => ({
          id: nylo.id,
          wave: nylo.state.wave,
          lane: nylo.state.lane,
          size: nylo.size as 1 | 2,
          split: nylo.state.split,
          styles: nylo.state.styles,
          aggressive: nylo.state.aggressive,
          pillar: pillarOf(nylo),
          age: nyloAge(nylo, tick),
          hp: nylo.vitals.hp - (incoming.get(nylo.id) ?? 0),
          seenHp: nylo.vitals.hp - (own.get(nylo.id) ?? 0),
          // Every Nylocas moves before the player does.
          position: positionIn(
            {
              age: nyloAge(nylo, ctx.tick),
              lane: nylo.state.lane,
              position: nylo.position,
              size: nylo.size as 1 | 2,
              pillar: pillarOf(nylo),
            },
            tick - ctx.tick,
          ),
        }),
      );
    for (const big of this.nylos(ctx)) {
      const gone = big.size === 2 ? nyloRemovalTick(big, ctx.tick) : null;
      if (gone === null || gone <= ctx.tick) continue;
      const { id, position, state } = big;
      nylos.push(
        comingSplit({ id, lane: state.lane, position: [...position] }, splitWave(this.clock.wave), gone - tick),
      );
    }
    const { nextCheckTick, wave } = this.clock;
    const coming = nextCheckTick === null ? Number.POSITIVE_INFINITY : nextCheckTick - tick;
    // At 0 it spawns on the very tick planned for: dropped then, a prefire would lose its place to a spare hit.
    return coming >= 0 && coming <= COMING_WAVE_TICKS ? [...nylos, ...comingWave(wave + 1, coming)] : nylos;
  }

  /** The bots' turn, after every Nylocas's: where a player's own move and attack come. */
  private runBots(ctx: EncounterContext): void {
    const bots = this.bots(ctx);
    for (const bot of bots) {
      const { state } = bot;
      // A Nylocas already spoken for is left to whoever has it, except where the calls share one.
      const taken = new Set([
        ...bots.filter((other) => other !== bot).flatMap((other) => other.state.goal?.npcIds ?? []),
        ...(this.playerPlan.first?.npcIds ?? []),
      ]);
      const nylos = this.plannedNylos(ctx, ctx.tick, bot.id);
      const { first } = planHits(
        {
          role: state.role,
          tile: bot.position,
          cooldown: Math.max(0, state.nextAttackTick - ctx.tick),
          spent: state.spent,
          locked: new Set(),
          keep: state.goal?.targetId ?? null,
          specialEnergy: state.specialAttack.energy,
        },
        { nylos, taken, ...this.pace(ctx.tick) },
      );
      state.specialAttack = tickSpecialAttack(state.specialAttack);
      state.goal = first;
      state.attack = null;
      state.path = first ? runToward(bot.position, first.tile) : [];
      bot.previousPosition = [...bot.position];
      const to = state.path.at(-1);
      if (to) {
        bot.facing = exactBearing(to[0] - bot.position[0], to[1] - bot.position[1]);
        bot.position = [...to];
      }
      const target = first && nylos.find(({ id }) => id === first.targetId);
      if (!first || !target || first.inTicks > 0 || target.age < 1) continue;
      const weapon = NYLOCAS_WEAPONS[first.weapon];
      const present = nylos.filter((nylo) => nylo.age >= 1);
      const hits = rollBotHits(
        bot,
        first.weapon,
        areaTargets(first.weapon, target, bot.position, present).map((nylo) => ({
          id: nylo.id,
          size: nylo.size,
          distance: footprintDistance(nylo, bot.position),
        })),
        this.botRandom,
      );
      for (const hit of hits) {
        const nylo = ctx.world.getNpc(hit.targetId);
        const immune = !nylo || !nyloDefinition.isActor(nylo) || this.isImmune(nylo, hit.style, ctx.tick, false);
        ctx.queueNpcHit?.(immune ? { ...hit, rolledDamage: 0, accuracySucceeded: false } : hit);
      }
      state.nextAttackTick = ctx.tick + weapon.speed;
      const { specialAttack } = state;
      state.specialAttack = { ...specialAttack, energy: specialAttack.energy - (weapon.specialEnergy ?? 0) };
      state.spent.set(target.id, (state.spent.get(target.id) ?? 0) + 1);
      state.attack = { weapon: first.weapon, targetId: target.id };
      emitBotAttack(ctx.tickEvents, first.weapon, bot.position, target);
      state.weapon = first.weapon;
      bot.facing = exactBearing(target.position[0] - bot.position[0], target.position[1] - bot.position[1]);
    }
    this.botStates = bots.map(({ position, previousPosition, facing, state }) => ({
      role: state.role,
      previousTile: [...previousPosition] as Coordinate,
      tile: [...position] as Coordinate,
      path: state.path,
      facing,
      weapon: state.weapon,
      targetId: state.goal?.targetId ?? null,
      attackedId: state.attack?.targetId ?? null,
      vengeance: state.vengeance,
    }));
  }

  /** A teammate's Vengeance is spent on the attack's damage, which they do not take. */
  private hitTeammate(nylo: NyloActor, teammateId: string, ctx: NpcDefinitionContext): void {
    const bot = this.bots(ctx).find(({ id }) => id === teammateId);
    if (!bot?.state.vengeance) return;
    const rebound = vengeanceDamage(Math.floor(this.random() * (NYLOCAS_MAX_HIT[nylo.size as 1 | 2] + 1)));
    if (rebound === 0) return;
    bot.state.vengeance = false;
    this.rebounds.push({
      attackerId: bot.id,
      targetId: nylo.id,
      style: 'typeless',
      attackKind: 'typeless',
      rolledDamage: rebound,
      accuracySucceeded: true,
      impactDelayTicks: RECOIL_DELAY_TICKS,
      sourceDeathPolicy: 'cancel-before-impact',
    });
  }

  /** The bots' Vengeance: their own first, then the mage's, who cannot cast it, then the others'. */
  private castVengeance(ctx: EncounterContext): void {
    for (const rebound of this.rebounds) ctx.queueNpcHit?.(rebound);
    this.rebounds = [];
    const player = ctx.world.getPlayer();
    const bots = this.bots(ctx);
    const venged = bots.find(({ id }) => id === this.vengedByPlayer);
    this.vengedByPlayer = null;
    if (venged) {
      venged.state.vengeance = true;
      emitBotVengeance(ctx.tickEvents, venged.id, false);
    }
    const mageFirst = [...bots].sort(
      (a, b) => Number(LUNAR_ROLES.has(a.state.role)) - Number(LUNAR_ROLES.has(b.state.role)),
    );
    for (const { id, state } of bots) {
      if (!LUNAR_ROLES.has(state.role) || ctx.tick < state.vengeanceReadyTick) continue;
      const isMage = player?.alive === true && this.role === 'mage';
      if (!state.vengeance) {
        state.vengeance = true;
        emitBotVengeance(ctx.tickEvents, id, true);
      } else if (isMage && player.combatTimers.lunar?.vengeance !== true) {
        player.combatTimers = {
          ...player.combatTimers,
          lunar: updateLunar(player.combatTimers.lunar, { vengeance: true }),
        };
        ctx.tickEvents.emit({ type: 'player_graphic_applied', spotAnimId: VENGEANCE_OTHER_SPOTANIM_ID });
      } else {
        const mate = mageFirst.find((other) => !other.state.vengeance);
        if (!mate) continue;
        mate.state.vengeance = true;
        emitBotVengeance(ctx.tickEvents, mate.id, false);
      }
      state.vengeanceReadyTick = ctx.tick + VENGEANCE_COOLDOWN_TICKS;
    }
    this.vengeanceTargets = mageFirst.filter(({ state }) => !state.vengeance).map(({ id }) => id);
  }

  /** A Spellbook Swap holds the player's next attack back, so the plan does too. */
  private holdForSwap(player: PlayerActor | null, tick: number): void {
    const lunar = player?.combatTimers.lunar;
    if (!lunar?.swapBook) return;
    // The cast's own tick has counted already.
    const castTick = tick - (SPELLBOOK_SWAP_TICKS - 1 - lunar.swapTicks);
    this.playerNextAttackTick = Math.max(this.playerNextAttackTick, castTick + SPELLBOOK_SWAP_ATTACK_DELAY_TICKS);
  }

  private castForPlayer(player: PlayerActor, ctx: EncounterContext): NylocasCast | null {
    if (!player.alive || this.outcome.phase !== 'active') return null;
    const { wave, lane } = CHARGE_AFTER[this.role];
    const bigUp = this.nylos(ctx).some(
      ({ alive, size, state }) => alive && size === 2 && state.wave === wave && state.lane === lane,
    );
    return planCast({
      player,
      hasThrall: ctx.world.getOwnedNpcs().some((npc) => npc.alive && thrallDefinition.isActor(npc)),
      nextHitTicks: this.nowCall?.ticks ?? null,
      isEntering: this.clock.wave === 0,
      isChargeDue: this.clock.wave >= wave && !bigUp,
      mateNeedsVengeance: this.vengeanceTargets.length > 0,
    });
  }

  /** What the player can do from the next tick on. */
  private planForPlayer(player: PlayerActor, nylos: readonly PlannedNylo[], ctx: EncounterContext): Plan {
    const next = ctx.tick + 1;
    const locked = this.nylos(ctx).filter((nylo) => nylo.state.playerLockTick !== null);
    const carries = (itemId: number) =>
      player.equipment.weapon === itemId || player.inventory.some((item) => item?.id === itemId);
    const hasSpecial = NYLOCAS_CALLS[this.role].some(
      ({ special, weapon }) => special && carries(NYLOCAS_WEAPONS[weapon].itemId),
    );
    return planHits(
      {
        role: this.role,
        tile: player.position,
        cooldown: Math.max(0, this.playerNextAttackTick - next),
        spent: this.playerSpent,
        locked: new Set(locked.map(({ id }) => id)),
        keep: this.playerPlan.first?.targetId ?? null,
        specialEnergy: hasSpecial ? player.specialAttack.energy : 0,
      },
      {
        nylos,
        taken: new Set(this.bots(ctx).flatMap((bot) => bot.state.goal?.npcIds ?? [])),
        ...this.pace(next),
      },
    );
  }

  private createMarks(ctx: EncounterContext): NylocasMark[] {
    const marks = new Map<string, Omit<NylocasMark, 'wave' | 'split'>>();
    const { first, next } = this.playerPlan;
    for (const [kind, planned] of [
      ['now', first],
      ['next', next],
    ] as const) {
      for (const npcId of planned?.npcIds ?? []) {
        if (!planned || marks.has(npcId)) continue;
        marks.set(npcId, {
          npcId,
          kind,
          weapon: planned.weapon,
          ticks: planned.inTicks,
          target: npcId === planned.targetId,
          called: planned.call !== null,
        });
      }
    }
    const mates = new Set(this.bots(ctx).flatMap((bot) => bot.state.goal?.npcIds ?? []));
    for (const nylo of this.nylos(ctx)) {
      if (!nylo.alive || marks.has(nylo.id)) continue;
      const expires = willExpire(
        { age: nyloAge(nylo, ctx.tick), size: nylo.size as 1 | 2, wave: nylo.state.wave, split: nylo.state.split },
        this.pace(ctx.tick),
      );
      marks.set(nylo.id, {
        npcId: nylo.id,
        kind: mates.has(nylo.id) ? 'mate' : expires ? 'leave' : 'other',
        ticks: 0,
        target: false,
        called: false,
      });
    }
    const up = new Map(this.nylos(ctx).map((nylo) => [nylo.id, nylo.state]));
    return [...marks.values()].flatMap((mark) => {
      const state = up.get(mark.npcId);
      return state ? [{ ...mark, wave: state.wave, split: state.split }] : [];
    });
  }

  private callOn(nylo: NyloActor): NylocasCall | null {
    if (nylo.state.split) return null;
    return (
      NYLOCAS_CALLS[this.role].find(
        (call) =>
          !call.special && call.wave === nylo.state.wave && call.lane === nylo.state.lane && call.size === nylo.size,
      ) ?? null
    );
  }

  /** A call is missed when its Nylocas is still up, untouched by the player, well after it could be hit. */
  private recordMissedCalls(ctx: EncounterContext): void {
    for (const nylo of this.nylos(ctx)) {
      const call = this.callOn(nylo);
      if (!call || !nylo.alive || this.callResults.has(call)) continue;
      if (nyloAge(nylo, ctx.tick) === Math.max(CALL_LATE_AGE, call.from + 6)) this.callResults.set(call, 'missed');
    }
  }

  private createNpcDefinitions(): NpcDefinitionCollection {
    return new NpcDefinitionCollection([
      nyloDefinition.register({
        support: (key, ctx) => this.support(key, ctx),
        fightTarget: (nylo, ctx) => this.fightTarget(nylo, ctx),
        hitTeammate: (nylo, teammateId, ctx) => this.hitTeammate(nylo, teammateId, ctx),
      }),
      supportDefinition.register({ collapse: (key) => this.fallen.push(key) }),
      botDefinition.register(undefined),
    ]);
  }

  private toDefinitionContext(ctx: EncounterContext): NpcDefinitionContext {
    return { ...ctx, random: this.random };
  }
}
