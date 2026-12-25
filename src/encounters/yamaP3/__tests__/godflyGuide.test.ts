import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearResolvedArenaConfigs,
  getArenaAllowUnboundedFallback,
  getArenaConfig,
  setArenaConfig,
} from '../../../core/constants';
import type { GameEvent } from '../../../core/events/types';
import type { SimulationEngine } from '../../../core/SimulationEngine';
import { EQUIPMENT_PRESETS } from '../../../data/playerPresets';
import { getPresetsForEncounter } from '../../../data/tilePackPresets';
import type { ObjTypeLoader } from '../../../rs/config/objtype/ObjTypeLoader';
import { loadCacheLoaders } from '../../../test/helpers/real-cache';
import { installYamaArena, yamaArenaAvailable } from '../../../test/helpers/yamaArena';
import { createEmptyCombatSupplies } from '../../../types/encounterLoadout';
import { createDefaultStats } from '../../../types/playerState';
import { type Coordinate, type MechanicsConfig, PrayerType } from '../../../types/simulation';
import { type GuideTarget, nextGuideTarget } from '../../guideClicks';
import { ALL_ENCOUNTER_KINDS } from '../../registry';
import { createSimulationEngineForNewRun, createSimulationEngineFromRunConfig } from '../../simulationEngineFactory';
import type { YamaFireballStart } from '../constants';
import { yamaGodflyInputs } from '../godflyAutoplay';
import { type GodflyCue, yamaGodflyCues } from '../godflyGuide';

/** Whole fights, some a dozen to a test: seconds each, and more on a busy machine. */
vi.setConfig({ testTimeout: 30_000 });

const GLYPHIC = 'yama_p3_glyphic';
const EMBERLIGHT = 29589;
const INQUISITORS_MACE = 24417;
const OBLIGATOR = 34715;
const ELDER_MAUL = 21003;
const AVERNIC_DEFENDER = 22322;
/** The presets' switches to one-shot a flare, and the melee gear they replace: the contract's is the weapon alone. */
const MAGIC_GEAR = [
  { itemId: 29594, slot: 'weapon' },
  { itemId: 31106, slot: 'hands' },
  { itemId: 12002, slot: 'amulet' },
] as const;
const MELEE_GEAR = [
  { itemId: EMBERLIGHT, slot: 'weapon' },
  { itemId: INQUISITORS_MACE, slot: 'weapon' },
  { itemId: OBLIGATOR, slot: 'weapon' },
  { itemId: 22981, slot: 'hands' },
  { itemId: 29804, slot: 'amulet' },
] as const;
/** Auto mode's alone: the weapon the contract's fight opens on, and the shield it takes off. */
const MAUL_GEAR = [
  { itemId: ELDER_MAUL, slot: 'weapon' },
  { itemId: AVERNIC_DEFENDER, slot: 'shield' },
] as const;
const FIRST_FLARES = 61;
/** The Obligator's styles, by button: Aggressive Thrust and the 3-tick Smash the simulator starts it on. */
const THRUST = 1;
const SMASH = 2;
/** Two of his cycles: every crash, wave and flare the fight repeats, the partial first cycle included. */
const TWO_CYCLES = 145;

interface FightSetup {
  readonly fireballStart?: YamaFireballStart;
  readonly seed?: number;
  readonly voidFlares?: boolean;
  readonly start?: Coordinate;
  readonly kind?: string;
  readonly loadout?: 'melee' | 'obligator';
  /** The Obligator's: its 5-tick Thrust unless set. */
  readonly attackStyle?: number;
  /** Mark of Darkness up from the start. */
  readonly mark?: boolean;
  readonly infiniteHealth?: boolean;
}

/** What the player does instead of the cue on a tick: nothing, or a click on another tile. */
type Mistake = 'nothing' | Coordinate;

interface Run {
  /** Where each tick was ended, from tick 0. */
  readonly tiles: Coordinate[];
  readonly cues: (readonly GodflyCue[] | null)[];
  readonly hits: number[];
  readonly flareHits: number[];
  readonly perfectDodges: number;
  readonly melees: number[];
  /** Ticks a wave, a fireball or a flare hurt the player on. */
  readonly hazards: number[];
  readonly flaresKilled: number;
}

describe('yamaGodflyCues', () => {
  const available = yamaArenaAvailable();
  let itemStats: ObjTypeLoader | null = null;
  const arena = getArenaConfig();
  const allowUnbounded = getArenaAllowUnboundedFallback();

  beforeAll(async () => {
    if (available) itemStats = (await loadCacheLoaders('pinned')).objTypeLoader;
  });
  beforeEach(async () => {
    clearResolvedArenaConfigs();
    if (available) await installYamaArena();
  });
  afterEach(() => {
    clearResolvedArenaConfigs();
    setArenaConfig(arena, allowUnbounded);
  });

  function startFight(setup: FightSetup = {}): SimulationEngine {
    const {
      fireballStart = 'random',
      seed = 1,
      voidFlares = false,
      start = [32, 36],
      kind = 'yama_p3',
      loadout: loadoutKey = 'melee',
      attackStyle = THRUST,
      mark = true,
      infiniteHealth = true,
    } = setup;
    const loadout = EQUIPMENT_PRESETS[kind === GLYPHIC ? GLYPHIC : 'yama_p3'][loadoutKey];
    const drawn = createSimulationEngineForNewRun({
      encounterConfig: {
        kind,
        mechanics: {
          yamaMageRange: true,
          yamaMelee: true,
          waves: true,
          fireballs: true,
          voidFlares,
          fireballStart,
          infiniteHealth,
          infiniteStamina: true,
        } as Partial<MechanicsConfig>,
      },
      objTypeLoader: itemStats,
      enableIntro: false,
      stats: createDefaultStats(),
      inventory: loadout.inventory,
      equipment: loadout.equipment,
      combatSupplies: loadout.supplies ?? createEmptyCombatSupplies(),
      attackStylePerCategory: { extending_chain_mace: attackStyle },
      startPosition: start,
      combatSeed: seed,
    }).getRunConfig();
    // The same crashes, flares and hits every time the test runs.
    const engine = createSimulationEngineFromRunConfig(
      { ...drawn, encounter: { kind, seeds: { encounterSeed: seed } } },
      itemStats,
    );
    if (!engine) throw new Error('A new run could not be rebuilt with its seed');
    if (mark) engine.castMarkOfDarkness();
    return engine;
  }

  function wear(engine: SimulationEngine, gear: typeof MAGIC_GEAR | typeof MELEE_GEAR): void {
    for (const { itemId, slot } of gear) {
      const inventoryIndex = engine.getState().inventory.findIndex((item) => item?.id === itemId);
      if (inventoryIndex >= 0) engine.applyAction({ type: 'equipFromInventory', inventoryIndex, itemId, slot });
    }
  }

  /**
   * A player who knows nothing but the cues: clicks what is due, waits otherwise, and changes gear when the
   * NPC cued changes. `mistakeOn` has them do something else on the click that would have acted on that tick.
   */
  function follow(
    engine: SimulationEngine,
    ticks: number,
    mistakeOn: (tick: number, from: Coordinate) => Mistake | null = () => null,
  ) {
    const run: Run = {
      tiles: [engine.getState().playerPosition],
      cues: [],
      hits: [],
      flareHits: [],
      perfectDodges: 0,
      melees: [],
      hazards: [],
      flaresKilled: 0,
    };
    const count = { perfectDodges: 0, flaresKilled: 0 };
    let walkTo = engine.getState().playerPosition;
    let worn: typeof MAGIC_GEAR | typeof MELEE_GEAR = MELEE_GEAR;

    for (let index = 0; index < ticks; index++) {
      const state = engine.getState();
      const tick = state.currentTick + 1;
      const cues = yamaGodflyCues(state);
      run.cues.push(cues);
      const due = cues?.[0]?.ticks === 0 ? cues[0].target : null;
      const mistake = mistakeOn(tick, state.playerPosition);
      const click =
        mistake === null
          ? due
          : mistake === 'nothing'
            ? null
            : ({ kind: 'tile', tile: mistake } satisfies GodflyCue['target']);

      const nextNpc = cues?.[0]?.target.kind === 'npc' ? cues[0].target.npcId : null;
      if (nextNpc !== null) {
        const gear = nextNpc === 'yama' ? MELEE_GEAR : MAGIC_GEAR;
        if (gear !== worn) wear(engine, gear);
        worn = gear;
      }
      if (click?.kind === 'npc') engine.applyAction({ type: 'attackTarget', targetId: click.npcId });
      if (click?.kind === 'tile') {
        engine.applyAction({ type: 'attackTarget', targetId: null });
        walkTo = click.tile;
      }
      engine.advanceTick(walkTo);

      const after = engine.getState();
      const events: readonly GameEvent[] = engine.getLastTickEvents();
      if (after.attackTarget !== null || click?.kind === 'npc') walkTo = after.playerPosition;
      run.tiles.push(after.playerPosition);
      for (const event of events) {
        if (event.type === 'yama_perfect_dodge') count.perfectDodges += 1;
        if (event.type === 'voidflare_destroyed') count.flaresKilled += 1;
        if (event.type !== 'attack_started') continue;
        if (event.sourceId === 'yama' && event.style === 'melee') run.melees.push(tick);
        if (event.sourceId === 'player') (event.targetId === 'yama' ? run.hits : run.flareHits).push(tick);
      }
      for (const { tick: hurtTick, source } of after.damageHistory) {
        if (hurtTick === tick && (source === 'Waves' || source === 'Fireball' || source === 'VoidFlare')) {
          run.hazards.push(tick);
        }
      }
    }
    return { ...run, ...count };
  }

  /** Auto mode plays, until either side is dead. */
  function playAuto(engine: SimulationEngine, maxTicks: number) {
    let walkTo = engine.getState().playerPosition;
    const hurt: string[] = [];
    const marks: number[] = [];
    let shotsPrayed = 0;
    const attackLevels: number[] = [];
    const specials: number[] = [];
    /** Where its mouse waits, and how many clicks it was waiting for. */
    let waitingOn: GuideTarget | null = null;
    let lastClick: GuideTarget | null = null;
    let clicks = 0;
    let foreseen = 0;
    let state = engine.getState();
    while (state.isAlive && state.npcs.some((npc) => npc.id === 'yama' && npc.alive) && state.currentTick < maxTicks) {
      for (const input of yamaGodflyInputs(state, lastClick)) {
        if (input.type === 'click') {
          clicks += 1;
          // The tile of a run is clicked once.
          if (input.target.kind === 'tile' && state.playerIsMoving) expect(input.target).not.toEqual(lastClick);
          lastClick = input.target;
          if (JSON.stringify(input.target) === JSON.stringify(waitingOn)) foreseen += 1;
        }
        if (input.type === 'castMarkOfDarkness') {
          marks.push(state.currentTick);
          engine.castMarkOfDarkness();
        } else if (input.type === 'protect') {
          engine.applyAction({ type: 'protectionPrayer', prayer: input.prayer });
        } else if (input.type === 'boost') {
          engine.applyAction({ type: 'offensivePrayer', prayer: input.prayer });
        } else if (input.type === 'attackStyle') {
          engine.setSelectedAttackStyleIndex(input.index);
        } else if (input.type === 'special') {
          engine.queueSpecialAttackToggle();
        } else if (input.type === 'use') {
          engine.applyAction({ type: 'itemAction', inventoryIndex: input.inventoryIndex });
        } else if (input.type === 'equip') {
          const slot = [...MAGIC_GEAR, ...MELEE_GEAR, ...MAUL_GEAR].find(({ itemId }) => itemId === input.itemId)?.slot;
          if (!slot) throw new Error(`Unexpected switch: ${input.itemId}`);
          engine.applyAction({ ...input, type: 'equipFromInventory', slot });
        } else if (input.target.kind === 'npc') {
          engine.applyAction({ type: 'attackTarget', targetId: input.target.npcId });
        } else {
          engine.applyAction({ type: 'attackTarget', targetId: null });
          walkTo = input.target.tile;
        }
      }
      waitingOn = nextGuideTarget(yamaGodflyCues(state)) ?? waitingOn;
      engine.advanceTick(walkTo);
      const { energy } = state.specialAttack;
      state = engine.getState();
      if (state.specialAttack.energy < energy) specials.push(state.currentTick);
      for (const event of engine.getLastTickEvents()) {
        if (event.type !== 'attack_started' || event.sourceId !== 'player' || event.targetId !== 'yama') continue;
        attackLevels.push(state.stats.attack.current);
      }
      if (state.attackTarget !== null) walkTo = state.playerPosition;
      for (const { tick, source, targetId, prayedCorrectly, effectiveDamage } of state.damageHistory) {
        if (tick !== state.currentTick || targetId !== 'player') continue;
        // His magic and ranged attacks do a little through the right prayer.
        if (source === 'YamaAttack' && prayedCorrectly) shotsPrayed += 1;
        else hurt.push(`${tick} ${source} ${effectiveDamage}`);
      }
    }
    return { state, hurt, marks, shotsPrayed, attackLevels, specials, foreseen: foreseen / clicks };
  }

  const due = (cues: readonly GodflyCue[] | null) => (cues?.[0]?.ticks === 0 ? describeTarget(cues[0]) : null);
  const describeTarget = ({ target }: GodflyCue) =>
    target.kind === 'npc' ? target.npcId : `${target.tile[0]},${target.tile[1]}`;
  /** What is due to be clicked while each tick from `from` to `to` shows. */
  const clicksShown = (run: Run, from: number, to: number) =>
    run.cues.slice(from, to + 1).map((cues) => due(cues) ?? '-');

  /** Every click promised comes round, a tick nearer each tick. */
  function expectCountdownsHeld(cues: Run['cues']): void {
    cues.forEach((shown, tick) => {
      const next = cues[tick + 1];
      for (const cue of shown ?? []) {
        if (cue.ticks === 0 || !next) continue;
        expect(next, `tick ${tick}: ${describeTarget(cue)} in ${cue.ticks}`).toContainEqual({
          target: cue.target,
          ticks: cue.ticks - 1,
        });
      }
    });
  }

  // The crash on his first beat, tick 4: its first set is aimed on tick 6 and its third explodes on 17.
  it.runIf(available).each([
    {
      fireballStart: 'vertical',
      clicks: ['yama', '-', '-', '31,32', 'yama', '32,34', '-', 'yama', '-', '-', '-', '30,35', '-', 'yama'],
      firstHits: [2, 6, 10, 13, 16, 19],
      hitsInTwoCycles: 39,
    },
    {
      fireballStart: 'horizontal',
      clicks: ['yama', '-', '-', '30,34', '-', '-', 'yama', '29,33', '-', 'yama', '-', '30,35', '-', 'yama'],
      firstHits: [2, 6, 12, 15, 19, 23],
      hitsInTwoCycles: 35,
    },
  ] as const)(
    '$fireballStart first: cues the route click by click, and who follows it is never hurt',
    ({ fireballStart, clicks, firstHits, hitsInTwoCycles }) => {
      const run = follow(startFight({ fireballStart }), TWO_CYCLES);

      expect(clicksShown(run, 5, 18)).toEqual(clicks);
      expect(run.hits.slice(0, 6)).toEqual(firstHits);
      expect(run.hits).toHaveLength(hitsInTwoCycles);
      // Six crashes of three sets.
      expect(run.perfectDodges).toBe(18);
      expect(run.melees).toEqual([]);
      expect(run.hazards).toEqual([]);
      // Out for each of his beats.
      for (let beat = 4; beat <= TWO_CYCLES; beat += 7) expect(run.tiles[beat][1]).toBeGreaterThanOrEqual(34);
    },
  );

  it.runIf(available).each(['vertical', 'horizontal'] as const)(
    '$0 first: a countdown runs down to the click it promised',
    (fireballStart) => {
      const { cues } = follow(startFight({ fireballStart, voidFlares: true }), TWO_CYCLES);

      expectCountdownsHeld(cues);
    },
  );

  it.runIf(available)('shows clicks on ticks in a row together, and none while the first set is awaited', () => {
    const { cues } = follow(startFight({ fireballStart: 'vertical' }), 14);
    const shown = (tick: number) => cues[tick]?.map((cue) => `${describeTarget(cue)} in ${cue.ticks}`);

    expect(shown(6)).toEqual([]);
    expect(shown(7)).toEqual(['31,32 in 1', 'yama in 2', '32,34 in 3']);
    expect(shown(8)).toEqual(['31,32 in 0', 'yama in 1', '32,34 in 2']);
    expect(shown(9)).toEqual(['yama in 0', '32,34 in 1']);
    // The click after the one due shows with it, however far off.
    expect(shown(10)).toEqual(['32,34 in 0', 'yama in 2']);
    expect(shown(11)).toEqual(['yama in 1']);
  });

  it.runIf(available).each([1, 2, 3, 4])(
    'kills every flare and is never hurt, through crashes either way round: seed %i',
    (seed) => {
      // And long enough for the last flare's hit to land.
      const run = follow(startFight({ seed, voidFlares: true }), TWO_CYCLES + 5);

      expect(run.melees).toEqual([]);
      expect(run.hazards).toEqual([]);
      expect(run.perfectDodges).toBe(18);
      expect(run.flareHits).toHaveLength(4);
      expect(run.flaresKilled).toBe(4);
      // From the step-back tile, after the burst they spawn in is over.
      for (const tick of run.flareHits) expect(run.tiles[tick]).toEqual([30, 35]);
      expect(run.flareHits[0]).toBeGreaterThan(FIRST_FLARES + 4);
    },
  );

  // Out on his beat, round the wave by its east side, and back to the hit tile.
  const EARLY_SKIP = [
    [32, 34],
    [32, 33],
    [30, 33],
    [30, 33],
  ];

  it.runIf(available).each([
    { why: 'with an attack ready', mark: true },
    // No tick off for a dodge, so the attack is not ready until the wave has passed.
    { why: 'with none ready', mark: false },
  ])('goes round the wave after the second crash in a square, $why', ({ mark }) => {
    for (const fireballStart of ['vertical', 'horizontal'] as const) {
      const run = follow(startFight({ fireballStart, mark }), TWO_CYCLES);

      for (const beat of [39, 109]) expect(run.tiles.slice(beat, beat + 4)).toEqual(EARLY_SKIP);
      expect(run.hits.includes(40)).toBe(mark || fireballStart === 'vertical');
      expect(run.melees).toEqual([]);
      expect(run.hazards).toEqual([]);
    }
  });

  it.runIf(available)('sends a player who is late for the square through the middle of the wave instead', () => {
    // The click out to 32, 34 for the beat on tick 39.
    const run = follow(startFight({ fireballStart: 'horizontal' }), 60, (tick) => (tick === 39 ? 'nothing' : null));

    expect(due(run.cues[38])).toBe('32,34');
    expect(run.tiles.slice(39, 42)).toEqual([
      [30, 35],
      [30, 35],
      [30, 33],
    ]);
    expect(run.melees).toEqual([]);
    expect(run.hazards).toEqual([]);
  });

  it.runIf(available)('sends a player who missed the click out to the next tile, not back to the one he left', () => {
    // The click out to the step-back tile for the beat on tick 18 is due while tick 16 shows.
    const run = follow(startFight({ fireballStart: 'vertical' }), 40, (tick) => (tick === 17 ? 'nothing' : null));

    expect(due(run.cues[16])).toBe('30,35');
    expect(run.tiles[17]).toEqual([32, 33]);
    // Still due while there is time, so the beat finds him out of range.
    expect(due(run.cues[17])).not.toBeNull();
    expect(run.tiles[18][1]).toBeGreaterThanOrEqual(34);
    expect(run.melees).toEqual([]);
    expect(run.hazards).toEqual([]);
  });

  it.runIf(available)('keeps a player off the route out of the crash and away from Yama, then has him back in', () => {
    // Off the tile the second set is aimed at, so the rest of the burst lands somewhere the method does not expect.
    const run = follow(startFight({ fireballStart: 'vertical' }), 60, (tick) => (tick === 9 ? [28, 35] : null));

    expect(run.tiles[9]).not.toEqual([31, 32]);
    expect(run.melees).toEqual([]);
    expect(run.hazards).toEqual([]);
    // No click on Yama until the last set is out, on tick 13.
    expect(clicksShown(run, 9, 12)).not.toContain('yama');
    expect(run.hits.find((tick) => tick > 9)).toBeLessThanOrEqual(19);
    // The next crash, on tick 25, is played as the method has it.
    expect(run.tiles.slice(27, 35)).toEqual([
      [30, 33],
      [30, 33],
      [30, 33],
      [31, 32],
      [31, 33],
      [32, 34],
      [32, 34],
      [32, 33],
    ]);
  });

  it.runIf(available).each([
    // Landing tiles north of him: straight in for a hit before his first beat.
    { start: [29, 39], first: 'yama' },
    { start: [33, 35], first: 'yama' },
    // Anywhere else: one click to the step-back tile.
    { start: [24, 30], first: '30,35' },
    { start: [36, 36], first: '30,35' },
  ] as const)(
    'brings a player who starts on $start onto the route unhurt, first clicking $first',
    ({ start, first }) => {
      const run = follow(startFight({ start: [...start] }), 40);

      expect(due(run.cues[0])).toBe(first);
      expect(run.melees).toEqual([]);
      expect(run.hazards).toEqual([]);
      expect(run.hits.length).toBeGreaterThanOrEqual(8);
    },
  );

  it.runIf(available)('does not walk a player past Yama on his beat to get there', () => {
    // Straight to the step-back tile from here is beside him on tick 4.
    const straight = follow(startFight({ start: [31, 24] }), 6, (tick) => (tick === 1 ? [30, 35] : 'nothing'));
    expect(straight.melees).toEqual([5]);

    const run = follow(startFight({ start: [31, 24] }), 40);
    expect(run.melees).toEqual([]);
    expect(run.hazards).toEqual([]);
    expect(run.hits.length).toBeGreaterThanOrEqual(8);
  });

  it.runIf(available).each(['yama_p3', GLYPHIC])(
    'after a mistake, only what was already too late to dodge still lands: %s',
    (kind) => {
      let hurt = 0;
      for (let seed = 1; seed <= 12; seed++) {
        const roll = seededRandom(seed);
        const mistakes: number[] = [];
        const run = follow(startFight({ kind, seed, voidFlares: seed % 2 === 0 }), 110, (tick, [x, y]) => {
          const chance = roll();
          if (chance >= 0.08) return null;
          mistakes.push(tick);
          if (chance < 0.05) return 'nothing';
          // No further than one tick's walk: the rest of a longer one is not in the state the cues are read from.
          return [x + Math.floor(roll() * 5) - 2, Math.max(33, y + Math.floor(roll() * 5) - 2)];
        });
        for (const tick of [...run.melees, ...run.hazards]) {
          hurt += 1;
          const sinceMistake = tick - Math.max(...mistakes.filter((mistake) => mistake < tick));
          expect(sinceMistake, `seed ${seed}, tick ${tick}`).toBe(1);
        }
      }
      // Mistakes do cost, or this shows nothing.
      expect(hurt).toBeGreaterThan(0);
    },
  );

  it.runIf(available).each([1, 2, 3, 4])(
    'auto mode wins the fight, hurt by nothing but shots it prayed against: seed %i',
    (seed) => {
      const engine = startFight({ seed, voidFlares: true, mark: false });
      const { state, hurt, marks, shotsPrayed, specials, foreseen } = playAuto(engine, 600);

      expect(state.npcs.some((npc) => npc.id === 'yama' && npc.alive)).toBe(false);
      expect(hurt).toEqual([]);
      expect(shotsPrayed).toBeGreaterThan(10);
      // Its mouse is there before the click is due.
      expect(foreseen).toBeGreaterThan(0.9);
      expect(marks[0]).toBe(0);
      expect(specials).toEqual([]);
    },
  );

  describe('under the Contract of Glyphic Attenuation', () => {
    // Between them, every way the contract's second and third waves can be late.
    it.runIf(available).each([1, 2, 3, 4, 5, 6, 7, 8, 12])(
      'keeps who follows it unhurt through its later waves, on countdowns that hold: seed %i',
      (seed) => {
        const run = follow(startFight({ kind: GLYPHIC, seed, voidFlares: true }), TWO_CYCLES + 5);

        expect(run.melees).toEqual([]);
        expect(run.hazards).toEqual([]);
        expect(run.perfectDodges).toBe(18);
        expect(run.flaresKilled).toBe(4);
        expect(run.hits.length).toBeGreaterThanOrEqual(28);
        expectCountdownsHeld(run.cues);
      },
    );

    it.runIf(available).each([1, 2, 3, 4, 5, 6, 7, 8])(
      'skips every later wave the same easy way: out to one tile, wait, one click on Yama: seed %i',
      (seed) => {
        for (const fireballStart of ['vertical', 'horizontal'] as const) {
          const run = follow(startFight({ kind: GLYPHIC, seed, fireballStart }), TWO_CYCLES);
          for (const beat of [39, 46, 109, 116]) {
            const why = `seed ${seed}, ${fireballStart}, beat ${beat}`;
            const outside = run.tiles[beat];
            const [x, y] = outside;
            const crossing = run.tiles.findIndex((tile, tick) => tick > beat && tile[1] !== y);

            expect(y, why).toBe(35);
            // One tile to click on the way out, since the last click on Yama.
            const clicksOut = clicksShown(run, beat - 4, beat - 1).filter((click) => click !== '-');
            expect(clicksOut.slice(clicksOut.lastIndexOf('yama') + 1), why).toSatisfy(
              (clicks: string[]) => clicks.length > 0 && clicks.every((click) => click === `${x},${y}`),
            );
            for (const tile of run.tiles.slice(beat, crossing)) expect(tile, why).toEqual(outside);
            expect(clicksShown(run, beat, crossing - 1), why).toEqual([
              ...Array<string>(crossing - 1 - beat).fill('-'),
              'yama',
            ]);
            expect(run.tiles[crossing], why).toEqual([x, 33]);
            expect(run.hits, why).toContain(crossing);
          }
          expect(run.melees).toEqual([]);
          expect(run.hazards).toEqual([]);
        }
      },
    );

    it.runIf(available).each([
      { loadout: 'melee', presetId: 'yama_p3_godfly_glyphic' },
      { loadout: 'obligator', presetId: 'yama_p3_godfly_glyphic_obligator' },
    ] as const)('uses the tiles its tile marker preset marks, and no other: $loadout', ({ loadout, presetId }) => {
      const used = new Set<string>();
      for (const seed of [1, 2, 3]) {
        for (const fireballStart of ['vertical', 'horizontal'] as const) {
          const run = follow(startFight({ kind: GLYPHIC, seed, fireballStart, voidFlares: true, loadout }), TWO_CYCLES);
          // From his first beat, once the player is on the route.
          for (const tile of run.tiles.slice(4)) used.add(tile.join(','));
          for (const click of clicksShown(run, 4, TWO_CYCLES)) if (click.includes(',')) used.add(click);
        }
      }

      const preset = getPresetsForEncounter(GLYPHIC).find(({ id }) => id === presetId);
      expect(preset?.markers.map(({ x, y }) => `${x},${y}`).sort()).toEqual([...used].sort());
    });

    // Fights that take several brews among them, and in 32 one is drunk while changing back from the staff.
    it.runIf(available).each([3, 7, 14, 32])(
      'auto mode wins on the hitpoints, prayer and supplies the loadout has: seed %i',
      (seed) => {
        const engine = startFight({ kind: GLYPHIC, seed, voidFlares: true, mark: false, infiniteHealth: false });
        const { state, hurt, shotsPrayed, foreseen } = playAuto(engine, 1400);

        expect(state.isAlive).toBe(true);
        expect(state.npcs.some((npc) => npc.id === 'yama' && npc.alive)).toBe(false);
        expect(hurt).toEqual([]);
        expect(shotsPrayed).toBeGreaterThan(20);
        expect(foreseen).toBeGreaterThan(0.9);
      },
    );

    it.runIf(available)('auto mode keeps its prayers up when it never needs a brew', () => {
      const engine = startFight({ kind: GLYPHIC, voidFlares: true, mark: false, infiniteHealth: true });
      const { state, hurt } = playAuto(engine, 1400);

      expect(state.npcs.some((npc) => npc.id === 'yama' && npc.alive)).toBe(false);
      expect(state.currentTick).toBeGreaterThan(300);
      expect(hurt).toEqual([]);
    });

    it.runIf(available)('auto mode keeps attacking through a sip, and waits out the potion delay', () => {
      const engine = startFight({ kind: GLYPHIC });
      const attackUnderWay = () =>
        engine.getState().attackTarget === 'yama' && due(yamaGodflyCues(engine.getState())) === null;
      for (let tick = 0; tick < 30 && !attackUnderWay(); tick++) follow(engine, 1);
      const state = engine.getState();
      expect(attackUnderWay()).toBe(true);

      const drinks = ({ type }: { type: string }) => type === 'use';
      const inputs = yamaGodflyInputs(state);
      expect(inputs.filter(drinks)).toHaveLength(1);
      // The sip alone would call the attack off.
      expect(inputs.at(-1)).toEqual({ type: 'click', target: { kind: 'npc', npcId: 'yama' } });

      const cooldownTracks = { ...state.cooldownTracks, potion: state.currentTick + 2 };
      expect(yamaGodflyInputs({ ...state, cooldownTracks }).filter(drinks)).toEqual([]);
    });

    it.runIf(available).each([
      ['melee', [32, 36], [2, 8]],
      ['obligator', [32, 36], [2, 8]],
      // The latest it gets to him.
      ['obligator', [26, 40], [5, 14]],
    ] as const)(
      'auto mode opens with two Elder maul specials, %s from %j, then never again',
      (loadout, start, ticks) => {
        const engine = startFight({
          kind: GLYPHIC,
          loadout,
          start: [...start],
          fireballStart: 'vertical',
          voidFlares: true,
          mark: false,
        });
        const { equipment } = EQUIPMENT_PRESETS[GLYPHIC][loadout];
        const { state, specials, hurt } = playAuto(engine, 300);

        expect(specials).toEqual(ticks);
        // Energy for a third is back.
        expect(state.specialAttack.energy).toBeGreaterThanOrEqual(50);
        expect(state.playerEquipment).toMatchObject({ weapon: equipment.weapon, shield: equipment.shield });
        expect(hurt).toEqual([]);
      },
    );

    it('auto mode prays Zeal where it is unlocked, and Piety where not', () => {
      const state = startFight({ kind: GLYPHIC }).getState();
      const prayedWith = (zealPrayer: boolean, boostPrayers: readonly PrayerType[] = []) =>
        yamaGodflyInputs({ ...state, boostPrayers, mechanicsConfig: { ...state.mechanicsConfig, zealPrayer } }).filter(
          ({ type }) => type === 'boost',
        );

      expect(prayedWith(true)).toEqual([{ type: 'boost', prayer: PrayerType.Zeal }]);
      expect(prayedWith(false)).toEqual([{ type: 'boost', prayer: PrayerType.Piety }]);
      // Another click would turn it off.
      expect(prayedWith(true, [PrayerType.Zeal])).toEqual([]);
    });
  });

  describe('with the Obligator, a tick slower', () => {
    it.runIf(available).each([
      {
        fireballStart: 'vertical',
        clicks: ['yama', '-', '-', '29,33', '-', '30,34', '-', '-', 'yama', '-', '-', '30,35', '-', 'yama'],
        firstHits: [2, 7, 14, 19, 24, 29],
      },
      {
        fireballStart: 'horizontal',
        clicks: ['yama', '-', '-', '30,34', '-', '-', 'yama', '29,33', '-', '-', 'yama', '30,35', '-', '-'],
        firstHits: [2, 7, 12, 16, 20, 27],
      },
    ] as const)(
      '$fireballStart first: dodges the crash on three tiles, never under him, and is never hurt',
      ({ fireballStart, clicks, firstHits }) => {
        const run = follow(startFight({ kind: GLYPHIC, loadout: 'obligator', fireballStart }), TWO_CYCLES);

        expect(clicksShown(run, 5, 18)).toEqual(clicks);
        expect(run.hits.slice(0, 6)).toEqual(firstHits);
        expect(run.perfectDodges).toBe(18);
        expect(run.tiles.filter(([, y]) => y < 33)).toEqual([]);
        expect(run.melees).toEqual([]);
        expect(run.hazards).toEqual([]);
      },
    );

    it.runIf(available).each([1, 2, 3, 4, 5, 6, 7, 8, 12])(
      'keeps who follows it unhurt through waves and flares, on countdowns that hold: seed %i',
      (seed) => {
        const run = follow(startFight({ kind: GLYPHIC, loadout: 'obligator', seed, voidFlares: true }), TWO_CYCLES + 5);

        expect(run.melees).toEqual([]);
        expect(run.hazards).toEqual([]);
        expect(run.perfectDodges).toBe(18);
        expect(run.flaresKilled).toBe(4);
        expect(run.hits.length).toBeGreaterThanOrEqual(22);
        expectCountdownsHeld(run.cues);
      },
    );

    it.runIf(available).each([1, 3, 4, 10])(
      'auto mode puts it on its 5-tick Thrust and wins on what the loadout has: seed %i',
      (seed) => {
        const engine = startFight({
          kind: GLYPHIC,
          loadout: 'obligator',
          seed,
          voidFlares: true,
          mark: false,
          infiniteHealth: false,
          attackStyle: SMASH,
        });
        const { state, hurt } = playAuto(engine, 1400);

        expect(engine.getAttackStylePerCategory().extending_chain_mace).toBe(THRUST);
        expect(state.isAlive).toBe(true);
        expect(state.npcs.some((npc) => npc.id === 'yama' && npc.alive)).toBe(false);
        expect(hurt).toEqual([]);
      },
    );

    it.runIf(available)('auto mode brews and boosts again between attacks, on one divine dose', () => {
      const engine = startFight({
        kind: GLYPHIC,
        loadout: 'obligator',
        seed: 20,
        voidFlares: true,
        mark: false,
        infiniteHealth: false,
      });
      const { state, attackLevels } = playAuto(engine, 1400);
      const held = (id: number) => state.inventory.filter((item) => item?.id === id).length;

      // Not on a full set of brews, so the levels did drop.
      expect(held(6685)).toBeLessThan(6);
      expect(attackLevels.length).toBeGreaterThan(40);
      expect(Math.min(...attackLevels)).toBe(118);
      expect(held(23688)).toBe(1);
      expect(held(4417)).toBe(0);
    });

    it.runIf(available)('auto mode keeps it on, its own special unused, when the mace is carried and no maul', () => {
      const state = startFight({ kind: GLYPHIC, loadout: 'obligator' }).getState();
      const inventory = state.inventory.map((item, slot) => (slot === 0 ? { id: INQUISITORS_MACE } : item));

      const inputs = yamaGodflyInputs({ ...state, inventory });
      expect(inputs.at(-1)).toMatchObject({ type: 'click', target: { kind: 'npc' } });
      expect(inputs.filter(({ type }) => type === 'equip' || type === 'special')).toEqual([]);
    });
  });

  it('auto mode does nothing where the guide does not guide', () => {
    expect(yamaGodflyInputs(startFight({ mark: false }).getState())).not.toEqual([]);
    expect(yamaGodflyInputs(startFight({ mark: false, kind: 'yama_p3_bloodied' }).getState())).toEqual([]);
  });

  it('is for the normal phase 3 fight and Glyphic Attenuation, while both sides live', () => {
    const shown = ALL_ENCOUNTER_KINDS.filter((kind) => kind.startsWith('yama_p3')).filter(
      (kind) => yamaGodflyCues(startFight({ kind }).getState()) !== null,
    );
    expect(shown).toEqual(['yama_p3', GLYPHIC]);

    const state = startFight().getState();
    expect(yamaGodflyCues({ ...state, isAlive: false })).toBeNull();
    const defeated = state.npcs.map((npc) => (npc.id === 'yama' ? { ...npc, alive: false } : npc));
    expect(yamaGodflyCues({ ...state, npcs: defeated })).toBeNull();
    const moved = state.npcs.map((npc) => (npc.id === 'yama' ? { ...npc, position: [29, 29] as Coordinate } : npc));
    expect(yamaGodflyCues({ ...state, npcs: moved })).toBeNull();
  });
});

function seededRandom(seed: number): () => number {
  let value = seed;
  return () => {
    value = (Math.imul(value, 1664525) + 1013904223) >>> 0;
    return value / 2 ** 32;
  };
}
