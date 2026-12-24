import { afterEach, describe, expect, it, vi } from 'vitest';
import { getArenaAllowUnboundedFallback, getArenaConfig, setArenaConfig } from '../../../core/constants';
import type { ReplayDisplayFrame } from '../../../core/ReplayRecorder';
import { SimulationEngine } from '../../../core/SimulationEngine';
import { ALL_ENCOUNTER_KINDS, encounterRegistry } from '../../../encounters/registry';
import { YAMA_SPAWN_FIREBALL_COMMAND, YAMA_SPAWN_VOID_FLARE_COMMAND } from '../../../encounters/yamaP3/commands';
import { YAMA_ENCOUNTER_RENDER_CONFIG } from '../../../encounters/yamaP3/renderConfig';
import { YAMA_ATTACK_PRELOAD_IDS } from '../../../encounters/yamaP3/spotAnims';
import { YamaEncounter } from '../../../encounters/yamaP3/YamaEncounter';
import { YAMA_NPC_ID } from '../../../rs/model/NpcModelLoader';
import { UNBOOTSTRAPPED_CACHE_MANAGER } from '../../../test/helpers/encounterScene';
import { legacyYamaRecording } from '../../../test/helpers/legacyEncounterRecordings';
import {
  activeWindows,
  IDENTITY_PROJECTION,
  installSyntheticSpotAnims,
  observeScene,
  replayContextAt,
  SCENE_OPTIONS,
  type SceneObservation,
  syntheticNpcAssets,
  VIEWPORT,
} from '../../../test/helpers/sceneObservation';
import type { SimulationState } from '../../../types/simulation';
import { log } from '../../../util/Logger';
import type { Projection2D } from '../../core/camera';
import type { RenderQueue } from '../../core/commands';
import { rgbaFromHex } from '../../core/types';
import type { FightStartCountdownPhase, SceneObjectFrameContext } from '../../graphics/sceneObjectTypes';
import { NpcInstanceManager, PRIMARY_NPC_ACTOR_ID } from '../../npc/NpcInstanceManager';
import { SceneCompositor } from '../SceneCompositor';
import { createSceneBuilderForKind } from '../sceneBuilderFactory';
import type { SceneOptions } from '../types';
import { YamaSceneCompositor } from '../YamaSceneCompositor';

const projection: Projection2D = {
  tileToScreen: ({ x, y }) => ({ x: x * 10, y: y * 10 }),
  tileDeltaToScreen: (delta) => ({ x: delta.x * 10, y: delta.y * 10 }),
  screenToTile: () => null,
  tilePolygonScreen: ({ x, y }) => [
    { x: x * 10, y: y * 10 },
    { x: x * 10 + 10, y: y * 10 },
    { x: x * 10 + 10, y: y * 10 + 10 },
    { x: x * 10, y: y * 10 + 10 },
  ],
};

describe('YamaSceneCompositor practice spawns', () => {
  it('draws practice fireballs and void flares while both mechanic toggles are off', () => {
    const engine = new SimulationEngine({ encounter: new YamaEncounter(), startPos: [31, 37] });
    engine.setMechanicsConfig({
      yamaMageRange: false,
      yamaMelee: false,
      waves: false,
      fireballs: false,
      voidFlares: false,
      infiniteHealth: true,
    });
    engine.queueEncounterCommand(YAMA_SPAWN_FIREBALL_COMMAND);
    engine.queueEncounterCommand(YAMA_SPAWN_VOID_FLARE_COMMAND);
    // Commands land on tick 1: the flare activates on 4, the first fireball set falls from 3.
    for (let tick = 1; tick <= 4; tick++) engine.advanceTick([31, 37]);
    const state = engine.getState();
    const yama = new YamaSceneCompositor();
    yama['effectTick'] = state.currentTick;
    const queue: RenderQueue = { replayPresentationReady: true, commands: [] };

    yama['renderEncounterEffectsLate'](queue, projection, 4, 4, state, state.mechanicsConfig, true, {
      renderMode: '2d',
    } as SceneOptions);

    const fireballGlyphs = queue.commands.filter((command) => command.kind === 'circle2d');
    // Flare tiles and charge bar share the void flare's z layers (35/36).
    const flareCommands = queue.commands.filter(
      (command) => command.kind === 'poly2d' && (command.zIndex === 35 || command.zIndex === 36),
    );
    expect(fireballGlyphs.length).toBeGreaterThan(0);
    expect(flareCommands).toHaveLength(5);
    yama.dispose();
  });
});

describe("YamaSceneCompositor Yama's centre", () => {
  it('anchors effects, before his model exists, at the height his model will stand at: the ground under his centre', () => {
    // Ground that falls with the square of x, so his centre's height and his footprint's corner average differ.
    const heights = Array.from({ length: 16 }, (_, x) => new Int32Array(16).fill(64 * x * x));
    const yama = new YamaSceneCompositor();
    yama['terrainHeights'] = heights;
    const size = yama['getPrimaryNpcRenderConfig']().size;
    const manager = new NpcInstanceManager();
    manager.setTerrainHeights(heights);
    const matrix = new Float32Array(16);
    manager['computeModelMatrixInto'](matrix, [3, 4], size, 0);

    expect(yama['resolvePrimaryNpcCenter']([3, 4])).toEqual([matrix[12], matrix[13], matrix[14]]);
    yama.dispose();
  });
});

describe('SceneCompositor scene objects', () => {
  it("hands each frame's fight-start countdown to the scene-object controller", () => {
    const update = vi.fn((_context: SceneObjectFrameContext<SimulationState>) => []);
    const yama = new YamaSceneCompositor();
    yama.setEncounterRenderConfig({ createSceneObjectController: () => ({ consumeEvents: () => {}, update }) });
    yama['setSceneObjectLocModelLoader']({ loadAnimatedLocMeshFrames: () => undefined });
    const state = new SimulationEngine({ encounter: new YamaEncounter(), startPos: [31, 37] }).getState();
    const draw = (fightStartCountdown?: FightStartCountdownPhase) =>
      yama.build(
        {
          simulationState: state,
          events: [],
          interpolatedTick: 0,
          speedMultiplier: 1,
          options: {
            renderMode: '3d',
            showCoordinates: false,
            showNpcClickbox: false,
            showTileMarkers: false,
            showTileMarkerLabels: false,
            showLineMarkers: false,
            showLineMarkerLabels: false,
            smoothTerrain: false,
            brightness: 1,
            contrast: 1,
            saturation: 1,
            encounterDebugFlags: {},
          },
          interaction: { hoveredTile: null, targetTile: null },
          ...(fightStartCountdown ? { fightStartCountdown } : {}),
        },
        projection,
        { width: 800, height: 600, dpr: 1 },
      );

    draw('holding');
    draw('released');
    draw();

    expect(update.mock.calls.map(([context]) => context.fightStartCountdown)).toEqual([
      'holding',
      'released',
      undefined,
    ]);
    yama.dispose();
  });
});

describe('SceneCompositor terrain loading', () => {
  it('makes a repeated request during a load wait for that load instead of returning early', async () => {
    const yama = new YamaSceneCompositor();
    let finish: (meshes: never[]) => void = () => {};
    const build = vi
      .spyOn(yama, 'buildTerrainMeshes3D')
      .mockImplementation(() => new Promise((resolve) => (finish = resolve as (meshes: never[]) => void)));
    const mapLoader = {} as Parameters<YamaSceneCompositor['loadTerrain']>[0];
    let secondSettled = false;

    const first = yama.loadTerrain(mapLoader);
    const second = yama.loadTerrain(mapLoader).then(() => {
      secondSettled = true;
    });
    await Promise.resolve();
    expect(secondSettled).toBe(false);

    finish([{} as never]);
    await Promise.all([first, second]);
    expect(build).toHaveBeenCalledOnce();
    expect(yama.isTerrainLoaded()).toBe(true);
    yama.dispose();
  });

  it('fails every joined request when the load fails, and starts afresh on the next request', async () => {
    const yama = new YamaSceneCompositor();
    vi.spyOn(log, 'error').mockImplementation(() => {});
    const failure = new Error('map square unreadable');
    const build = vi
      .spyOn(yama, 'buildTerrainMeshes3D')
      .mockRejectedValueOnce(failure)
      .mockResolvedValueOnce([{} as never]);
    const mapLoader = {} as Parameters<YamaSceneCompositor['loadTerrain']>[0];

    const results = await Promise.allSettled([yama.loadTerrain(mapLoader), yama.loadTerrain(mapLoader)]);
    expect(results).toEqual([
      { status: 'rejected', reason: failure },
      { status: 'rejected', reason: failure },
    ]);
    expect(yama.isTerrainLoaded()).toBe(false);

    await yama.loadTerrain(mapLoader);
    expect(build).toHaveBeenCalledTimes(2);
    expect(yama.isTerrainLoaded()).toBe(true);
    yama.dispose();
  });

  it('publishes no terrain from a load that finishes after dispose', async () => {
    const yama = new YamaSceneCompositor();
    let finish: (meshes: never[]) => void = () => {};
    vi.spyOn(yama, 'buildTerrainMeshes3D').mockImplementation(
      () => new Promise((resolve) => (finish = resolve as (meshes: never[]) => void)),
    );
    const load = yama.loadTerrain({} as Parameters<YamaSceneCompositor['loadTerrain']>[0]);

    yama.dispose();
    finish([{} as never]);
    await load;

    expect(yama.isTerrainLoaded()).toBe(false);
  });
});

describe('Yama Godfly Guide plugin', () => {
  const NEXT = rgbaFromHex('#ffd400');
  const DUE = rgbaFromHex('#00ff00');
  const WAIT = rgbaFromHex('#ffffff');
  const built: SceneCompositor[] = [];
  afterEach(() => {
    for (const scene of built.splice(0)) scene.dispose();
  });

  /** The fight on `tick`, the player having stood on `at` since it began. */
  function fightOn(tick: number, at: [number, number]): SimulationState {
    const engine = new SimulationEngine({ encounter: new YamaEncounter(), startPos: at });
    while (engine.getState().currentTick < tick) engine.advanceTick(at);
    return engine.getState();
  }

  /** Tick 6, on the hit tile and attacking him, before the first fireballs show which way they fall. */
  function holding(): SimulationState {
    const engine = new SimulationEngine({ encounter: new YamaEncounter(), startPos: [30, 35] });
    for (let tick = 1; tick <= 5; tick++) engine.advanceTick([30, 35]);
    engine.applyAction({ type: 'attackTarget', targetId: 'yama' });
    engine.advanceTick([30, 33]);
    return engine.getState();
  }

  /** The guide's tiles in one color, and every number it puts over the floor. */
  function drawn(state: SimulationState, showYamaGodflyGuide = true, scene = yamaScene()) {
    const context = {
      simulationState: state,
      events: [],
      interpolatedTick: state.currentTick,
      speedMultiplier: 1,
      options: { ...SCENE_OPTIONS, renderMode: '2d' as const, showYamaGodflyGuide },
      interaction: { hoveredTile: null, targetTile: null },
    };
    const queue = scene.build(context, projection, { width: 800, height: 600, dpr: 1 });
    const outlined = (color: typeof DUE) => [
      ...new Set(
        queue.commands.flatMap((command) =>
          command.kind === 'poly2d' && command.stroke && sameColor(command.stroke.color, color)
            ? [`${command.points[0].x / 10},${command.points[0].y / 10}${command.fill ? ' filled' : ''}`]
            : [],
        ),
      ),
    ];
    return {
      due: outlined(DUE),
      next: outlined(NEXT),
      wait: outlined(WAIT),
      numbers: (queue.tickCounters ?? []).map(({ text, screenX, screenY }) => ({ text, screenX, screenY })),
    };
  }
  const sameColor = (a: object, b: object) => JSON.stringify(a) === JSON.stringify(b);

  function yamaScene(): YamaSceneCompositor {
    const scene = new YamaSceneCompositor();
    scene.setEncounterRenderConfig(YAMA_ENCOUNTER_RENDER_CONFIG);
    built.push(scene);
    return scene;
  }

  const FOOTPRINT = Array.from({ length: 25 }, (_, index) => `${29 + Math.floor(index / 5)},${28 + (index % 5)}`);

  it('marks Yama when the click due is on him, and the tile after it with the ticks left', () => {
    // In for a hit, then out to the step-back tile for his first beat.
    const { due, next, numbers } = drawn(fightOn(0, [30, 35]));
    expect(due.sort()).toEqual([...FOOTPRINT].sort());
    expect(next).toEqual(['30,35']);
    expect(numbers).toEqual([{ text: '1', screenX: 300, screenY: 350 }]);
  });

  it('fills in the tile due, and outlines him with the ticks left until he is', () => {
    const { due, next, numbers } = drawn(fightOn(3, [30, 33]));
    expect(due).toEqual(['30,35 filled']);
    expect(next.sort()).toEqual([...FOOTPRINT].sort());
    expect(numbers).toEqual([{ text: '1', screenX: 310, screenY: 300 }]);
  });

  it('holds the cue still when the click it asks for is made, until the tick acts on it', () => {
    const state = fightOn(0, [30, 35]);
    const scene = yamaScene();
    const before = drawn(state, true, scene);
    expect(drawn({ ...state, attackTarget: 'yama' }, true, scene)).toEqual(before);
  });

  it('draws nothing while it is off', () => {
    const nothing = { due: [], next: [], wait: [], numbers: [] };
    expect(drawn(fightOn(3, [30, 33]), false)).toEqual(nothing);
    expect(drawn(holding(), false)).toEqual(nothing);
  });

  it("says to wait on the player's own tile when there is nothing to click", () => {
    expect(drawn(holding())).toEqual({
      due: [],
      next: [],
      wait: ['30,33'],
      numbers: [{ text: 'Wait', screenX: 300, screenY: 330 }],
    });
  });

  it('leaves the wait out while a click is to come, and once the player is dead', () => {
    expect(drawn(fightOn(3, [30, 33])).wait).toEqual([]);
    expect(drawn({ ...holding(), isAlive: false })).toEqual({ due: [], next: [], wait: [], numbers: [] });
  });
});

describe('Yama Melee Counter plugin', () => {
  const BESIDE_YAMA: [number, number] = [31, 33];
  const YAMA_KINDS = ALL_ENCOUNTER_KINDS.filter((kind) => kind.startsWith('yama_p3'));
  const built: SceneCompositor[] = [];
  afterEach(() => {
    for (const scene of built.splice(0)) scene.dispose();
  });

  function engineFor(kind: string): SimulationEngine {
    const encounter = encounterRegistry.create(kind);
    if (!encounter) throw new Error(`No encounter for ${kind}`);
    return new SimulationEngine({ encounter, startPos: BESIDE_YAMA });
  }

  function numbersOver(
    scene: SceneCompositor,
    state: SimulationState,
    showYamaMeleeCounter: boolean,
    topChromeRects?: SceneOptions['topChromeRects'],
  ) {
    const context = {
      simulationState: state,
      events: [],
      interpolatedTick: state.currentTick,
      speedMultiplier: 1,
      options: { ...SCENE_OPTIONS, renderMode: '2d' as const, showYamaMeleeCounter, topChromeRects },
      interaction: { hoveredTile: null, targetTile: null },
    };
    return scene.build(context, projection, { width: 800, height: 600, dpr: 1 }).tickCounters ?? [];
  }

  function yamaScene(): YamaSceneCompositor {
    const scene = new YamaSceneCompositor();
    scene.setEncounterRenderConfig(YAMA_ENCOUNTER_RENDER_CONFIG);
    built.push(scene);
    return scene;
  }

  it.each(YAMA_KINDS)('%s: counts over his head, red on the 1 and green on the rest', (kind) => {
    const engine = engineFor(kind);
    const scene = yamaScene();
    const drawn: string[] = [];
    // Tick 0 to his first attack on 4, then a whole count to the one on 11.
    for (let tick = 0; tick <= 11; tick++) {
      if (tick > 0) engine.advanceTick(BESIDE_YAMA);
      const state = engine.getState();
      const [number, ...others] = numbersOver(scene, state, true);
      expect(others).toEqual([]);
      drawn.push(`${number?.text} ${number?.textColor}`);
      // Centred on his footprint, clear above the place his health bar hangs from.
      const [x, y] = state.primaryNpcPosition;
      expect(number?.screenX).toBe((x + 2.5) * 10);
      expect((number?.screenY ?? 0) + (number?.fontSize ?? 0) / 2).toBeLessThan((y + 2.5) * 10);
    }
    const green = [2, 3, 4, 5, 6, 7].map((count) => `${count} #00ff00`);
    const cycle = [...green].reverse();
    expect(drawn).toEqual([...cycle.slice(3), '1 #ff0000', ...cycle, '1 #ff0000', '7 #00ff00']);
  });

  describe('where the interface or the edge of the view is over his head', () => {
    const state = () => engineFor('yama_p3').getState();
    function box(topChromeRects?: SceneOptions['topChromeRects']) {
      const [number] = numbersOver(yamaScene(), state(), true, topChromeRects);
      if (!number) throw new Error('Expected a counter');
      return { x: number.screenX, top: number.screenY - number.fontSize / 2, height: number.fontSize };
    }

    it('comes down to just under the boss bar, and under what is below that', () => {
      const { x, top, height } = box();
      const bossBar = { x: x - 100, y: top - 10, width: 200, height: 42 };
      const below = { x: x - 100, y: bossBar.y + bossBar.height + height / 2, width: 200, height: 20 };

      expect(box([bossBar]).top).toBe(bossBar.y + bossBar.height + 2);
      // Whichever way round they are given.
      expect(box([below, bossBar]).top).toBe(below.y + below.height + 2);
      expect(box([bossBar, below]).top).toBe(below.y + below.height + 2);
    });

    it('stays over his head beside, above and below what does not cover it', () => {
      const { x, top, height } = box();
      expect(
        box([
          { x: x - 300, y: top, width: 200, height },
          { x: x + 100, y: top, width: 200, height },
          { x: x - 100, y: top - 30, width: 200, height: 20 },
          { x: x - 100, y: top + height + 10, width: 200, height: 20 },
        ]).top,
      ).toBe(top);
    });

    it('stays in the view when his head is above it', () => {
      const scene = yamaScene();
      const fight = state();
      const offTop = { ...projection, tileToScreen: () => ({ x: 400, y: -120 }) };
      const queue = scene.build(
        {
          simulationState: fight,
          events: [],
          interpolatedTick: fight.currentTick,
          speedMultiplier: 1,
          options: { ...SCENE_OPTIONS, renderMode: '2d', showYamaMeleeCounter: true },
          interaction: { hoveredTile: null, targetTile: null },
        },
        offTop,
        { width: 800, height: 600, dpr: 1 },
      );
      expect(queue.tickCounters).toMatchObject([{ screenX: 400, screenY: 26, fontSize: 48, bold: true }]);
    });
  });

  it('draws nothing while the plugin is off', () => {
    expect(numbersOver(yamaScene(), engineFor('yama_p3').getState(), false)).toEqual([]);
  });

  // The lobby has no fight and a scene that draws no NPC overheads.
  const OTHER_FIGHTS = ALL_ENCOUNTER_KINDS.filter((kind) => kind !== 'lobby' && !kind.startsWith('yama_p3'));
  it.each(OTHER_FIGHTS)('%s: has no such counter', (kind) => {
    const scene = createSceneBuilderForKind(kind, { cacheManager: UNBOOTSTRAPPED_CACHE_MANAGER });
    if (!(scene instanceof SceneCompositor)) throw new Error(`Expected ${kind} to build a SceneCompositor`);
    built.push(scene);
    const state = engineFor(kind).getState();
    expect(scene['npcOverheadNumbers'](state, { ...SCENE_OPTIONS, showYamaMeleeCounter: true })).toEqual([]);
  });
});

/**
 * Characterization of a recording of Yama's semantic events and snapshot (`legacyYamaRecording`).
 * Observed only through the render queue and NPC poses, so it pins what a player sees, not how the
 * scene produces it.
 */
describe('legacy Yama recording: continuous playback versus direct seek', () => {
  let recorded: readonly ReplayDisplayFrame[] | undefined;
  // Built inside the tests: constructing the engine sets the global arena, which `afterEach` resets.
  const legacyFrames = () => {
    recorded ??= legacyYamaRecording().frames;
    return recorded;
  };
  const idleSeqIds = new Set(YAMA_ENCOUNTER_RENDER_CONFIG.preloadNpcTypes?.flatMap(({ idleSeqId }) => idleSeqId ?? []));
  const built: SceneCompositor[] = [];
  const arena = getArenaConfig();
  const unbounded = getArenaAllowUnboundedFallback();
  afterEach(() => {
    for (const scene of built.splice(0)) scene.dispose();
    vi.restoreAllMocks();
    setArenaConfig(arena, unbounded);
  });

  async function legacyScene() {
    // The yama_p3 scene's compositor, with Yama's authored config: these frames load no terrain, so
    // the descriptor's map squares the resolved config adds would change nothing.
    const scene = new YamaSceneCompositor();
    scene.setEncounterRenderConfig(YAMA_ENCOUNTER_RENDER_CONFIG);
    built.push(scene);
    const { loader, animation } = syntheticNpcAssets((id) => (id === YAMA_NPC_ID ? 5 : 1));
    await scene.loadNpc(loader, animation);
    installSyntheticSpotAnims(scene, YAMA_ATTACK_PRELOAD_IDS);
    const context = {
      speedMultiplier: 1,
      interaction: { hoveredTile: null, targetTile: null },
      options: SCENE_OPTIONS,
    };
    return (cycle: number, paused = false) =>
      observeScene(
        scene,
        scene.build({ ...context, ...replayContextAt(legacyFrames(), cycle, paused) }, IDENTITY_PROJECTION, VIEWPORT),
      );
  }

  async function continuous(cycle: number, step = 5): Promise<SceneObservation> {
    const at = await legacyScene();
    for (let shown = 0; shown < cycle; shown += step) at(shown);
    return at(cycle);
  }

  const seek = async (cycle: number) => (await legacyScene())(cycle, true);
  const cued = ({ poses }: SceneObservation) =>
    Object.fromEntries(Object.entries(poses).filter(([, pose]) => !idleSeqIds.has(pose.seqId)));
  // The magic attack on tick 10: its impact on the player at once, its cast on Yama 30 cycles later.
  const impact = (frame: number) => ({ spotAnimId: 3247, frame, at: [33.5, 36.5, 0] });
  const cast = (frame: number) => ({ spotAnimId: 3246, frame, at: [31.5, 30.5, 0] });

  it.each([
    { cycle: 305, poses: {}, effects: [impact(0)] },
    { cycle: 335, poses: { [PRIMARY_NPC_ACTOR_ID]: { seqId: 12144, frame: 2 } }, effects: [cast(0), impact(1)] },
    { cycle: 345, poses: { [PRIMARY_NPC_ACTOR_ID]: { seqId: 12144, frame: 2 } }, effects: [cast(0), impact(2)] },
    // The melee attack on tick 13 plays the secondary clip at once.
    { cycle: 395, poses: { [PRIMARY_NPC_ACTOR_ID]: { seqId: 12146, frame: 2 } }, effects: [] },
  ])('shows the same attack at cycle $cycle whether played or sought', async ({ cycle, poses, effects }) => {
    for (const observation of [await continuous(cycle), await seek(cycle)]) {
      expect(cued(observation)).toEqual(poses);
      expect(observation.effects).toEqual(effects);
    }
  });

  it('starts and ends the attack effects and body clips on the same cycles whether played or sought', async () => {
    const at = await legacyScene();
    const played = activeWindows((cycle) => at(cycle), 0, 480, idleSeqIds);
    // A non-melee attack reserves the body now and plays it after its 30-cycle internal delay, for
    // three ticks; a melee attack plays its secondary clip at once.
    const clips = { [`${PRIMARY_NPC_ACTOR_ID}:12144`]: [330, 389], [`${PRIMARY_NPC_ACTOR_ID}:12146`]: [390, 399] };
    const effects = { 3247: [300, 359], 3246: [330, 389] };
    expect(played).toEqual({ effects, clips });
    const sought = async (cycle: number) => {
      const observation = await seek(cycle);
      return [
        ...observation.effects.map(({ spotAnimId }) => String(spotAnimId)),
        ...Object.entries(cued(observation)).map(([actorId, { seqId }]) => `${actorId}:${seqId}`),
      ];
    };
    for (const [key, [first, last]] of Object.entries({ ...effects, ...clips })) {
      expect(await sought(first - 1), `${key} before ${first}`).not.toContain(key);
      expect(await sought(first), `${key} at ${first}`).toContain(key);
      expect(await sought(last), `${key} at ${last}`).toContain(key);
      expect(await sought(last + 1), `${key} after ${last}`).not.toContain(key);
    }
  });
});

describe("Yama's body on the NPC clock", () => {
  const arena = getArenaConfig();
  const unbounded = getArenaAllowUnboundedFallback();
  const built: SceneCompositor[] = [];
  afterEach(() => {
    for (const scene of built.splice(0)) scene.dispose();
    vi.restoreAllMocks();
    setArenaConfig(arena, unbounded);
  });

  async function yamaScene() {
    const scene = new YamaSceneCompositor();
    scene.setEncounterRenderConfig(YAMA_ENCOUNTER_RENDER_CONFIG);
    built.push(scene);
    const { loader, animation } = syntheticNpcAssets((id) => (id === YAMA_NPC_ID ? 5 : 1));
    await scene.loadNpc(loader, animation);
    installSyntheticSpotAnims(scene, YAMA_ATTACK_PRELOAD_IDS);
    return scene;
  }

  // Live play takes each frame's snapshot as it arrives: the cast's reservation on tick 10 plays the
  // body 30 cycles later and the melee on tick 13 at once, on the displayed cycle whatever the wall
  // clock does between frames, exactly as the replay and its seeks show it.
  it('starts the live cast and melee bodies on the cycles replay shows them, whatever the frame time', async () => {
    const frames = legacyYamaRecording().frames;
    const scene = await yamaScene();
    const now = vi.spyOn(performance, 'now').mockReturnValue(1000);
    const live = (cycle: number) => {
      const frame = frames[Math.min(frames.length - 1, Math.floor(cycle / 30))];
      if (!frame) throw new RangeError(`No frame for cycle ${cycle}`);
      // An uneven wall clock: long and short frames, none of them the displayed time.
      now.mockReturnValue(1000 + cycle * 37 + (cycle % 7) * 90);
      return observeScene(
        scene,
        scene.build(
          {
            speedMultiplier: 1,
            interaction: { hoveredTile: null, targetTile: null },
            options: SCENE_OPTIONS,
            simulationState: frame.state,
            events: frame.events,
            interpolatedTick: cycle / 30,
          },
          IDENTITY_PROJECTION,
          VIEWPORT,
        ),
      );
    };
    const idleSeqIds = new Set(
      YAMA_ENCOUNTER_RENDER_CONFIG.preloadNpcTypes?.flatMap(({ idleSeqId }) => idleSeqId ?? []),
    );

    expect(activeWindows(live, 0, 480, idleSeqIds).clips).toEqual({
      [`${PRIMARY_NPC_ACTOR_ID}:12144`]: [330, 389],
      [`${PRIMARY_NPC_ACTOR_ID}:12146`]: [390, 399],
    });
  });
});
