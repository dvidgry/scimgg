import { beforeAll, describe, expect, it, vi } from 'vitest';
import { isGreatOlmSnapshot } from '../../../core/encounters/snapshot';
import type { SimulationEngine } from '../../../core/SimulationEngine';
import { EQUIPMENT_PRESETS } from '../../../data/playerPresets';
import { getPresetsForEncounter } from '../../../data/tilePackPresets';
import { OLM_LEFT_CLAW_ACTOR_ID, OLM_RIGHT_CLAW_ACTOR_ID } from '../../../npcs/olm/constants';
import type { ObjTypeLoader } from '../../../rs/config/objtype/ObjTypeLoader';
import { loadCacheLoaders, skipWithoutRealCache } from '../../../test/helpers/real-cache';
import { createEmptyCombatSupplies } from '../../../types/encounterLoadout';
import { createDefaultStats, RUN_ENERGY_MAX } from '../../../types/playerState';
import { type Coordinate, type MechanicsConfig, PrayerType, type SimulationState } from '../../../types/simulation';
import { type GuideTarget, nextGuideTarget } from '../../guideClicks';
import { createSimulationEngineForNewRun, createSimulationEngineFromRunConfig } from '../../simulationEngineFactory';
import { GREAT_OLM_KIND, OLM_CLAW_SPECIAL_EVENT, OLM_CYCLE_STEP, type OlmSide } from '../constants';
import type { OlmCyclePlace, OlmGuidePlan } from '../guidePlan';
import { olmGuide, shownOlmGuide } from '../olmGuide';
import { olmGuideInputs } from '../olmGuideAutoplay';
import { olmScytheGuide } from '../scytheGuide';
import { ACCURATE, olmShadowGuide } from '../shadowGuide';
import { headAttackedThisTick, olmState, restoreArenaGlobalsAfterEach } from './olmTestHelpers';

/** Whole fights, several to a test: seconds each, and more on a busy machine. */
vi.setConfig({ testTimeout: 60_000 });

const SCYTHE = 22325;
const SHADOW = 27275;
/** The Max (Shadow) loadout's magic gear, by the slot it goes to, and the melee gear it starts in. */
const MAGIC_GEAR = { head: 21018, body: 21021, legs: 21024, cape: 21791, amulet: 12002, hands: 31106 } as const;
const MELEE_GEAR = { head: 26382, body: 26384, legs: 26386, cape: 21295, amulet: 29801, hands: 22981 } as const;
const WALLS = ['east', 'west'] as const;
const ELEMENTS = ['acid', 'crystal', 'flame'] as const;
/** Ticks round his cycle. */
const LOOP = 16;
/** By when any opening is in the loop: the rise, and two cycles. */
const SETTLED = 48;

interface Tick {
  readonly tick: number;
  readonly plan: OlmGuidePlan;
  readonly hit: boolean;
  readonly headAttack: boolean;
  readonly special: boolean;
  /** Nothing out to dodge while the tick shows. */
  readonly clear: boolean;
}

describe('Olm Guide', () => {
  restoreArenaGlobalsAfterEach();
  const available = !skipWithoutRealCache('pinned');
  let itemStats: ObjTypeLoader | null = null;
  beforeAll(async () => {
    if (available) itemStats = (await loadCacheLoaders('pinned')).objTypeLoader;
  });

  /** On the scythe alone, so the hand lasts, on the shadow in the gear for it, or on the whole `loadout`. */
  function startFight(
    seed: number,
    mechanics: Partial<MechanicsConfig>,
    gear: 'scythe' | 'shadow' | 'loadout' = 'scythe',
  ) {
    const loadout = EQUIPMENT_PRESETS[GREAT_OLM_KIND].max_shadow_tbow;
    const worn = {
      scythe: { weapon: SCYTHE },
      shadow: { weapon: SHADOW, ...MAGIC_GEAR },
      loadout: loadout.equipment,
    };
    const drawn = createSimulationEngineForNewRun({
      encounterConfig: {
        kind: GREAT_OLM_KIND,
        mechanics: {
          olmAttacks: true,
          olmSpecials: true,
          olmMageHandDead: true,
          olmStartPhase: '1',
          infiniteHealth: true,
          infinitePrayer: true,
          infiniteStamina: true,
          ...mechanics,
        } as Partial<MechanicsConfig>,
      },
      objTypeLoader: itemStats,
      enableIntro: false,
      stats: createDefaultStats(),
      inventory: loadout.inventory,
      equipment: worn[gear],
      combatSupplies: loadout.supplies ?? createEmptyCombatSupplies(),
      attackStylePerCategory: gear === 'shadow' ? { powered_staff: ACCURATE } : {},
      combatSeed: seed,
    }).getRunConfig();
    const engine = createSimulationEngineFromRunConfig(
      { ...drawn, encounter: { kind: GREAT_OLM_KIND, seeds: { encounterSeed: seed } } },
      itemStats,
    );
    if (!engine) throw new Error('A new run could not be rebuilt with its seed');
    return engine;
  }

  /**
   * A player who knows nothing but the cues: clicks what is due and waits otherwise. `isLate` has them miss
   * the click of a tick.
   */
  function follow(
    engine: SimulationEngine,
    ticks: number,
    isLate: (tick: number) => boolean = () => false,
    guide: (state: SimulationState) => OlmGuidePlan | null = olmScytheGuide,
  ): Tick[] {
    const run: Tick[] = [];
    let walkTo: Coordinate = engine.getState().playerPosition;
    let fighting = false;
    for (let index = 0; index < ticks; index++) {
      const state = engine.getState();
      const plan = guide(state);
      // The hand is down.
      if (plan === null) break;
      const due = plan?.cues[0]?.ticks === 0 && !isLate(state.currentTick) ? plan.cues[0].target : null;
      if (due) {
        fighting = due.kind === 'npc';
        engine.applyAction({ type: 'attackTarget', targetId: due.kind === 'npc' ? due.npcId : null });
        if (due.kind === 'tile') walkTo = due.tile;
      }
      if (fighting) walkTo = state.playerPosition;
      const { fallingCrystals, crystalBombs, acidPools } = olmState(engine);
      const clear = ![fallingCrystals, crystalBombs, acidPools].some((hazards) => (hazards?.length ?? 0) > 0);
      engine.advanceTick(walkTo);
      const events = engine.getLastTickEvents();
      run.push({
        tick: state.currentTick,
        plan,
        hit: events.some((event) => event.type === 'attack_started' && event.sourceId === 'player'),
        headAttack: headAttackedThisTick(engine),
        special: events.some((event) => (event.type as string) === OLM_CLAW_SPECIAL_EVENT),
        clear,
      });
    }
    return run;
  }

  const count = (run: readonly Tick[], key: 'hit' | 'headAttack' | 'special') => run.filter((tick) => tick[key]).length;
  const fightCases = WALLS.flatMap((side) => ELEMENTS.map((element) => ({ side, element })));

  it.runIf(available).each(fightCases)(
    '$side wall, $element: whoever follows the cues hits three times for each attack taken, with no special',
    ({ side, element }) => {
      for (let seed = 1; seed <= 3; seed++) {
        const run = follow(startFight(seed, { olmSide: side, olmElement: element }), 288);
        const settled = run.slice(SETTLED);
        const turns = settled.length / LOOP;
        expect(count(settled, 'special'), `seed ${seed} specials`).toBe(0);
        expect(count(settled, 'hit'), `seed ${seed} hits`).toBeGreaterThanOrEqual(3 * turns - 1);
        // A crystal or a pool in the way can cost an extra one now and then.
        expect(count(settled, 'headAttack'), `seed ${seed} attacks`).toBeLessThanOrEqual(turns + 2);
      }
    },
  );

  it.runIf(available).each(WALLS)('%s wall, phase 3: keeps to 3:1 with every element at once', (olmSide) => {
    for (let seed = 1; seed <= 3; seed++) {
      const settled = follow(startFight(seed, { olmSide, olmStartPhase: '3' }), 288).slice(SETTLED);
      expect(count(settled, 'special')).toBe(0);
      expect(count(settled, 'hit')).toBeGreaterThanOrEqual((3 * settled.length) / LOOP - 1);
    }
  });

  it.runIf(available).each(WALLS)('%s wall: a click promised comes due when it said', (olmSide) => {
    // Nothing on the floor to change the way.
    const run = follow(startFight(1, { olmSide, olmElement: 'flame' }), 200);
    let held = 0;
    run.slice(SETTLED).forEach(({ plan }, index, ticks) => {
      const next = ticks[index + 1]?.plan;
      for (const cue of plan.cues) {
        if (cue.ticks === 0 || !next || isDodging(plan) || isDodging(next)) continue;
        expect(next.cues).toContainEqual({ target: cue.target, ticks: cue.ticks - 1 });
        held++;
      }
    });
    expect(held).toBeGreaterThan(100);
  });
  const isDodging = (plan: OlmGuidePlan | null) => plan !== null && plan.fix !== null;

  it.runIf(available).each(fightCases)(
    '$side wall, $element: after a late click it leads back to 3:1, and says why until it is there',
    ({ side, element }) => {
      // Each tick of the loop in turn, with three cycles after it to recover in.
      for (let late = 0; late < LOOP; late++) {
        const lateTick = SETTLED + LOOP + late;
        const run = follow(
          startFight(late + 1, { olmSide: side, olmElement: element }),
          lateTick + 6 * LOOP,
          (tick) => tick >= lateTick && tick < lateTick + 2,
        );
        const label = `late at ${late}`;
        const recovered = run.slice(lateTick + 3 * LOOP);
        expect(count(recovered, 'special'), label).toBe(0);
        expect(count(recovered, 'hit'), label).toBeGreaterThanOrEqual(8);
        // Every special it could not save them from was said to be coming, or explained once out.
        for (const { tick, special } of run.slice(lateTick)) {
          if (special) expect(run.find((other) => other.tick === tick + 1)?.plan.fix, label).not.toBeNull();
        }
        // The countdown back ends in the loop.
        expect(recovered.at(-1)?.plan.fix?.back ?? 0, label).toBe(0);
      }
    },
  );

  it.runIf(available)('clicks exactly the tiles of its preset, in the elements it marks them for', () => {
    const used = new Set<string>();
    for (const olmSide of WALLS) {
      for (const olmElement of ['crystal', 'flame'] as const) {
        const run = follow(startFight(1, { olmSide, olmElement }), 200).slice(SETTLED);
        run.forEach(({ plan }, index) => {
          // With the way back from the last dodge done too.
          const clear = run.slice(Math.max(0, index - LOOP), index + 1).every((tick) => tick.clear);
          const due = clear && plan.fix === null && plan.cues[0]?.ticks === 0 ? plan.cues[0].target : null;
          if (due?.kind === 'tile') used.add(String(due.tile));
        });
      }
    }
    const preset = getPresetsForEncounter(GREAT_OLM_KIND).find(({ id }) => id === 'great_olm_scythe_3_1');
    expect([...used].sort()).toEqual(preset?.markers.map(({ x, y }) => `${x},${y}`).sort());
  });

  it.runIf(available).each([
    { hand: 'Melee Hand', gear: 'scythe', guide: olmScytheGuide, mechanics: {} },
    {
      hand: 'Mage Hand',
      gear: 'shadow',
      guide: olmShadowGuide,
      mechanics: { olmStartPhase: '2', olmMageHandDead: false },
    },
  ] as const)('on the $gear: says where he is in A N A S, how it shows, and what his next step brings', (method) => {
    const answers = new Set<string>();
    const tells = new Set<string>();
    for (const olmSide of WALLS) {
      for (let seed = 1; seed <= 4; seed++) {
        const engine = startFight(seed, { olmSide, olmElement: 'crystal', ...method.mechanics }, method.gear);
        const run = follow(engine, 240, (tick) => (tick + seed * 5) % 23 < 4, method.guide);
        // The ticks he takes a step on.
        const steps = run.filter(({ plan }) => plan.cycle?.ticks === 1);
        steps.forEach(({ plan, tick, headAttack, special }, index) => {
          const { step, due, tell, action } = plan.cycle as OlmCyclePlace;
          const label = `${olmSide} seed ${seed} tick ${tick}: ${due}, ${action}`;
          answers.add(action);
          tells.add(tell);
          expect(special, label).toBe(action.startsWith('Too late'));
          if (headAttack) expect(due, label).toMatch(/attack|A$/);
          if (action.startsWith('Stay')) expect(headAttack, label).toBe(true);
          if (action.startsWith('Be out') || action.startsWith('Keep')) expect(headAttack, label).toBe(false);

          const last = steps[index - 1];
          if (!last) return;
          expect(step, label).toBe(((last.plan.cycle?.step ?? 0) + 1) % 4);
          if (tell.startsWith('He attacked')) expect(last.headAttack, label).toBe(true);
          if (tell.startsWith('He turned')) expect(last.headAttack, label).toBe(false);
          expect(/Owed|\+/.test(due), label).toBe(tell.startsWith('He turned'));
          const sinceS = /(\d) steps? after/.exec(tell)?.[1];
          if (sinceS) expect(Number(sinceS), label).toBe(step);
        });
      }
    }
    expect([...answers].sort()).toEqual([
      'Be out of his sight before it',
      'Keep hitting',
      'Stay in his sight and take it',
      'Too late to hide: answer it',
    ]);
    expect(tells.size).toBe(5);
  });

  it.runIf(available)('names the phase and which way he faces', () => {
    const place = olmGuide(startFight(1, { olmStartPhase: '2', olmElement: 'flame' }).getState())?.cycle;
    expect(place).toMatchObject({ phase: 'Phase 2, Flame', facing: 'facing the middle' });
    const last = olmGuide(startFight(1, { olmStartPhase: '3' }).getState())?.cycle;
    expect(last?.phase).toBe('Phase 3, all elements');
  });

  it.runIf(available)('holds its cue still once clicked, until the tick acts on it', () => {
    const engine = startFight(1, { olmSide: 'east', olmElement: 'crystal' });
    follow(engine, SETTLED);
    const state = engine.getState();
    const plan = shownOlmGuide(state);
    const clicked = state.attackTarget === null ? OLM_LEFT_CLAW_ACTOR_ID : null;
    expect(shownOlmGuide({ ...state, attackTarget: clicked })).toEqual(plan);
    engine.advanceTick(state.playerPosition);
    expect(shownOlmGuide(engine.getState())).toEqual(olmScytheGuide(engine.getState()));
  });

  it.runIf(available)('stays quiet where the method is not to be played', () => {
    const headPhase = startFight(1, { olmStartPhase: 'head' } as Partial<MechanicsConfig>);
    const passive = startFight(1, { olmAttacks: false } as Partial<MechanicsConfig>);
    const unarmed = startFight(1, {});
    unarmed.setInventory(unarmed.getState().inventory.map(() => null));
    unarmed.setEquipment({ weapon: 4151 });
    for (const engine of [headPhase, passive, unarmed]) {
      for (let index = 0; index < 20; index++) {
        expect(olmScytheGuide(engine.getState())).toBeNull();
        expect(olmGuideInputs(engine.getState())).toEqual([]);
        engine.advanceTick(engine.getState().playerPosition);
      }
    }
  });

  it.runIf(available).each([
    { olmStartPhase: '1', guides: false },
    // Phase 3's hands never clench.
    { olmStartPhase: '3', guides: true },
  ] as const)('with the Mage Hand up in phase $olmStartPhase, guides: $guides', ({ olmStartPhase, guides }) => {
    const engine = startFight(1, { olmStartPhase });
    follow(engine, 20);
    const state = engine.getState();
    if (!isGreatOlmSnapshot(state.encounter)) throw new Error('Not the Great Olm');
    const olm = state.encounter.state;
    const rightClaw = { ...olm.rightClaw, state: 'active' as const };
    expect(olmScytheGuide(state)).not.toBeNull();
    const withMageHand = { ...state, encounter: { ...state.encounter, state: { ...olm, rightClaw } } };
    expect(olmScytheGuide(withMageHand) !== null).toBe(guides);
  });

  it.runIf(available)('auto mode drinks what it needs, one at a time, and clicks the hand again after it', () => {
    const engine = startFight(1, { olmSide: 'east', olmElement: 'crystal' }, 'loadout');
    follow(engine, 24);
    const base: SimulationState = {
      ...engine.getState(),
      playerHP: 99,
      overloadTicksRemaining: 100,
      prayerEnhanceTicksRemaining: 100,
      cooldownTracks: { food: 0, potion: 0, combo_food: 0 },
    };
    const drinks = (changes: Partial<SimulationState>) => {
      const state = { ...base, ...changes };
      const uses = olmGuideInputs(state).flatMap((input) => (input.type === 'use' ? [input.inventoryIndex] : []));
      return uses.map((slot) => itemStats?.load(state.inventory[slot]?.id ?? -1)?.name?.replace(/\(\d\)$/, ''));
    };
    const { prayerState, runEnergy } = base;
    expect(drinks({})).toEqual([]);
    expect(drinks({ playerHP: 65 })).toEqual(["Xeric's aid (+)"]);
    expect(drinks({ overloadTicksRemaining: undefined })).toEqual(['Overload (+)']);
    // It takes 50 hitpoints.
    expect(drinks({ overloadTicksRemaining: undefined, playerHP: 69 })).toEqual([]);
    expect(drinks({ prayerEnhanceTicksRemaining: undefined })).toEqual(['Prayer enhance (+)']);
    expect(drinks({ prayerState: { ...prayerState, points: 30 } })).toEqual(['Revitalisation (+)']);
    expect(drinks({ runEnergy: { ...runEnergy, energy: 0.4 * RUN_ENERGY_MAX } })).toEqual(['Stamina potion']);
    expect(drinks({ playerHP: 65, overloadTicksRemaining: undefined })).toEqual(["Xeric's aid (+)"]);

    // On a tick with no click of the guide's own due, the hand is clicked again after a sip.
    let waiting = engine.getState();
    while (olmScytheGuide(waiting)?.cues[0]?.ticks === 0 || waiting.attackTarget === null) {
      follow(engine, 1);
      waiting = engine.getState();
    }
    const SUPPLIED = { overloadTicksRemaining: 100, prayerEnhanceTicksRemaining: 100 };
    const clicks = (playerHP: number) =>
      olmGuideInputs({ ...waiting, ...SUPPLIED, playerHP }).filter(({ type }) => type === 'click');
    expect(clicks(65)).toEqual([{ type: 'click', target: { kind: 'npc', npcId: OLM_LEFT_CLAW_ACTOR_ID } }]);
  });

  it.runIf(available).each(WALLS)('%s wall: publishes when he acts next, and the hits that turn him', (olmSide) => {
    for (const olmStartPhase of ['1', '2', '3'] as const) {
      const engine = startFight(3, { olmSide, olmStartPhase });
      let walkTo = engine.getState().playerPosition;
      let fighting = false;
      let steps = 0;
      for (let index = 0; index < 160; index++) {
        const before = olmState(engine);
        const cue = olmScytheGuide(engine.getState())?.cues[0];
        if (cue?.ticks === 0) {
          engine.applyAction({ type: 'attackTarget', targetId: cue.target.kind === 'npc' ? cue.target.npcId : null });
          fighting = cue.target.kind === 'npc';
          if (cue.target.kind === 'tile') walkTo = cue.target.tile;
        }
        engine.advanceTick(fighting ? engine.getState().playerPosition : walkTo);
        const after = olmState(engine);
        const acted = after.cycleStep !== before.cycleStep;
        expect(acted, `tick ${index}`).toBe(before.headActionTicks === 1);
        if (acted) {
          steps++;
          const isFree = before.cycleStep === OLM_CYCLE_STEP.NULL || before.cycleStep === OLM_CYCLE_STEP.SPECIAL;
          if (isFree) expect(after.clawHits?.left && !landedNow(engine)).toBeFalsy();
        }
        // The next phase starts his cycle over.
        if (after.phase !== before.phase || after.leftClaw.state !== 'active') break;
      }
      expect(steps).toBeGreaterThan(5);
    }
  });
  const landedNow = (engine: SimulationEngine) =>
    engine.getLastTickEvents().some((event) => event.type === 'attack_started' && event.sourceId === 'player');

  const AVOIDABLE = ['OlmPrayerSphere', 'OlmCrystalBurst', 'OlmPortal', 'OlmFlameWall', 'OlmLightning'];

  /** The Mage Hand up, in the shadow's gear: with a hand that dies, as many fights as it takes. */
  const shadowRun = (
    seed: number,
    side: OlmSide,
    element: (typeof ELEMENTS)[number],
    isLate?: (t: number) => boolean,
  ) =>
    follow(
      startFight(seed, { olmSide: side, olmElement: element, olmStartPhase: '2', olmMageHandDead: false }, 'shadow'),
      300,
      isLate,
      olmShadowGuide,
    );

  it.runIf(available).each(ELEMENTS)(
    'west wall, %s: with the shadow he never attacks or casts a special',
    (element) => {
      let hits = 0;
      let ticks = 0;
      for (let seed = 1; seed <= 4; seed++) {
        const settled = shadowRun(seed, 'west', element).slice(LOOP);
        expect(count(settled, 'headAttack'), `seed ${seed} attacks`).toBe(0);
        expect(count(settled, 'special'), `seed ${seed} specials`).toBe(0);
        hits += count(settled, 'hit');
        ticks += settled.length;
      }
      // 12 hits take 60 ticks at the weapon's own speed.
      expect(ticks).toBeGreaterThan(200);
      expect(hits / ticks).toBeGreaterThan(12 / 64);
    },
  );

  it.runIf(available).each(ELEMENTS)(
    'east wall, %s: with the shadow it hits at least 8 times for each attack taken, with no special',
    (element) => {
      let hits = 0;
      let ticks = 0;
      let attacks = 0;
      for (let seed = 1; seed <= 4; seed++) {
        const settled = shadowRun(seed, 'east', element).slice(LOOP);
        expect(count(settled, 'special'), `seed ${seed} specials`).toBe(0);
        hits += count(settled, 'hit');
        attacks += count(settled, 'headAttack');
        ticks += settled.length;
      }
      expect(ticks).toBeGreaterThan(200);
      expect(hits / ticks).toBeGreaterThan(11 / 64);
      expect(hits).toBeGreaterThanOrEqual(8 * attacks);
    },
  );

  it.runIf(available).each(WALLS)('%s wall: with the shadow, a late click is led back from', (side) => {
    for (let late = 0; late < LOOP; late++) {
      const lateTick = LOOP + late;
      const run = shadowRun(1 + (late % 4), side, 'crystal', (tick) => tick >= lateTick && tick < lateTick + 2);
      for (const { tick, special } of run) {
        const after = run.find((other) => other.tick === tick + 1);
        if (special && after) expect(after.plan.fix, `late at ${late}`).not.toBeNull();
      }
      const recovered = run.slice(lateTick + 2 * LOOP);
      expect(count(recovered, 'special'), `late at ${late}`).toBe(0);
      expect(count(recovered, 'headAttack'), `late at ${late}`).toBeLessThanOrEqual(2);
    }
  });

  it.runIf(available)("clicks exactly the shadow preset's tiles, and marks each for its own wall's method", () => {
    const preset = getPresetsForEncounter(GREAT_OLM_KIND).find(({ id }) => id === 'great_olm_shadow');
    for (const [side, method] of [
      ['west', '12:0'],
      ['east', '8:1'],
    ] as const) {
      const used = new Set<string>();
      for (let seed = 1; seed <= 4; seed++) {
        const run = shadowRun(seed, side, 'flame').slice(LOOP);
        run.forEach(({ plan }, index) => {
          const clear = run.slice(Math.max(0, index - LOOP), index + 1).every((tick) => tick.clear);
          const due = clear && plan.fix === null && plan.cues[0]?.ticks === 0 ? plan.cues[0].target : null;
          if (due?.kind === 'tile') used.add(String(due.tile));
        });
      }
      const marked = preset?.markers.filter(({ label }) => label?.startsWith(method)).map(({ x, y }) => `${x},${y}`);
      expect([...used].sort(), side).toEqual(marked?.sort());
    }
  });

  it.runIf(available)('guides the shadow on the Mage Hand first, once it is worn and on Accurate', () => {
    const engine = startFight(1, { olmStartPhase: '2', olmMageHandDead: false }, 'shadow');
    const state = engine.getState();
    const inventory = [{ id: SHADOW }, ...state.inventory.slice(1)];
    const holding = (weapon: number): SimulationState => ({
      ...state,
      inventory,
      playerEquipment: { ...state.playerEquipment, weapon },
    });
    expect(olmGuide(state)?.cues[0]?.target).toEqual({ kind: 'npc', npcId: OLM_RIGHT_CLAW_ACTOR_ID });

    const onLongrange = { ...state, selectedAttackStyleIndex: 1 };
    expect(olmShadowGuide(onLongrange)).toMatchObject({ cues: [], fix: { now: expect.stringContaining('Accurate') } });
    // Shown at once, not from the next tick.
    expect(shownOlmGuide(state)?.cues).not.toEqual([]);
    expect(shownOlmGuide(onLongrange)?.cues).toEqual([]);
    expect(olmGuideInputs(onLongrange)).toContainEqual({ type: 'attackStyle', index: ACCURATE });
    expect(olmGuide(holding(SCYTHE))).toMatchObject({ cues: [], fix: { now: "Put on Tumeken's shadow" } });

    // In phase 3 either hand can come first: the weapon worn says which.
    const inPhase3 = (from: SimulationState): SimulationState => {
      if (!isGreatOlmSnapshot(from.encounter)) throw new Error('Not the Great Olm');
      return { ...from, encounter: { ...from.encounter, state: { ...from.encounter.state, phase: 3 } } };
    };
    expect(olmGuide(inPhase3(state))).toEqual(olmShadowGuide(inPhase3(state)));
    expect(olmShadowGuide(inPhase3(holding(SCYTHE)))).toBeNull();
    expect(olmGuide(inPhase3(holding(SCYTHE)))).toEqual(olmScytheGuide(inPhase3(holding(SCYTHE))));
  });

  const SLOTS = new Map(
    [MAGIC_GEAR, MELEE_GEAR].flatMap((gear) =>
      Object.entries(gear).map(([slot, id]) => [id as number, slot as keyof typeof MAGIC_GEAR] as const),
    ),
  );

  /** Auto mode plays on the loadout's own hitpoints and supplies, until the Melee Hand or the player is dead. */
  function playAuto(seed: number, olmSide: OlmSide, olmStartPhase: '1' | '2', olmMageHandDead = true) {
    const engine = startFight(
      seed,
      {
        olmSide,
        olmStartPhase,
        olmMageHandDead,
        infiniteHealth: false,
        infinitePrayer: false,
        infiniteStamina: false,
      },
      'loadout',
    );
    let walkTo = engine.getState().playerPosition;
    let fighting = false;
    let mauls = 0;
    let specials = 0;
    let unready = 0;
    let lowest = 99;
    let state = engine.getState();
    const avoidable: string[] = [];
    /** Where its mouse waits, and how many clicks it was waiting for. */
    let waitingOn: GuideTarget | null = null;
    let lastClick: GuideTarget | null = null;
    let clicks = 0;
    let foreseen = 0;
    while (state.isAlive && olmState(engine).leftClaw.state !== 'defeated' && state.currentTick < 600) {
      for (const input of olmGuideInputs(state, lastClick)) {
        if (input.type === 'click') {
          clicks++;
          lastClick = input.target;
          if (JSON.stringify(input.target) === JSON.stringify(waitingOn)) foreseen++;
        }
        if (input.type === 'protect') engine.applyAction({ type: 'protectionPrayer', prayer: input.prayer });
        else if (input.type === 'boost') engine.applyAction({ type: 'offensivePrayer', prayer: input.prayer });
        else if (input.type === 'special') engine.queueSpecialAttackToggle();
        else if (input.type === 'attackStyle') engine.applyAction({ type: 'attackStyleChange', index: input.index });
        else if (input.type === 'use') engine.applyAction({ type: 'itemAction', inventoryIndex: input.inventoryIndex });
        else if (input.type === 'equip') {
          const { inventoryIndex, itemId } = input;
          engine.applyAction({
            type: 'equipFromInventory',
            inventoryIndex,
            itemId,
            slot: SLOTS.get(itemId) ?? 'weapon',
          });
        } else if (input.target.kind === 'npc') {
          engine.applyAction({ type: 'attackTarget', targetId: input.target.npcId });
          fighting = true;
        } else {
          fighting = false;
          engine.applyAction({ type: 'attackTarget', targetId: null });
          walkTo = input.target.tile;
        }
      }
      waitingOn = nextGuideTarget(shownOlmGuide(state)?.cues) ?? waitingOn;
      if (fighting) walkTo = state.playerPosition;
      const { energy } = state.specialAttack;
      engine.advanceTick(walkTo);
      state = engine.getState();
      if (state.specialAttack.energy < energy) mauls++;
      if (engine.getLastTickEvents().some((event) => (event.type as string) === OLM_CLAW_SPECIAL_EVENT)) specials++;
      if (landedNow(engine)) {
        const onMageHand = state.playerEquipment.weapon === SHADOW;
        const gear = Object.entries(onMageHand ? MAGIC_GEAR : MELEE_GEAR);
        const isWorn = gear.every(([slot, id]) => state.playerEquipment[slot as keyof typeof MAGIC_GEAR] === id);
        const isBoosted = state.boostPrayers.includes(onMageHand ? PrayerType.Augury : PrayerType.Piety);
        if (!isWorn || !isBoosted) unready++;
      }
      lowest = Math.min(lowest, state.playerHP);
      for (const { tick, source } of state.damageHistory) {
        if (tick === state.currentTick && AVOIDABLE.includes(source ?? '')) avoidable.push(`${source} at ${tick}`);
      }
    }
    return {
      alive: state.isAlive,
      killed: olmState(engine).leftClaw.state === 'defeated',
      tick: state.currentTick,
      mauls,
      specials,
      unready,
      lowest,
      avoidable,
      foreseen: foreseen / clicks,
    };
  }

  it.runIf(available).each(WALLS)(
    '%s wall: auto mode kills the hand on the loadout, hurt by nothing it can avoid',
    (side) => {
      const report = [];
      for (const phase of ['1', '2'] as const) {
        for (let seed = 1; seed <= 6; seed++) {
          const fight = playAuto(seed, side, phase);
          report.push(fight);
        }
      }
      for (const fight of report) {
        expect(fight).toMatchObject({ alive: true, killed: true, avoidable: [] });
        expect(fight.mauls).toBeGreaterThanOrEqual(2);
      }
    },
  );

  it.runIf(available).each(WALLS)(
    '%s wall: auto mode kills the Mage Hand with the shadow, then the Melee Hand, each in its own gear',
    (side) => {
      for (let seed = 1; seed <= 4; seed++) {
        const fight = playAuto(seed, side, '2', false);
        expect(fight).toMatchObject({ alive: true, killed: true, avoidable: [], specials: 0, unready: 0 });
        // Its mouse is there before the click is due.
        expect(fight.foreseen).toBeGreaterThan(0.9);
        expect(fight.mauls).toBeGreaterThanOrEqual(2);
      }
    },
  );
});
