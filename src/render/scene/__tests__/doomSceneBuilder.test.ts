import { describe, expect, it, vi } from 'vitest';
import { DelvePlayer } from '../../../encounters/doom/__tests__/delvePlayer';
import { DOOM_KIND } from '../../../encounters/doom/constants';
import { doomDelveInputs } from '../../../encounters/doom/delveAutoplay';
import { doomDelveCues } from '../../../encounters/doom/delveGuide';
import { DelveLearn } from '../../../encounters/doom/delveLearn';
import { startDoomRun } from '../../../encounters/doom/trace';
import { encounterScene } from '../../../test/helpers/encounterScene';
import { SCENE_OPTIONS } from '../../../test/helpers/sceneObservation';
import type { SimulationState } from '../../../types/simulation';
import type { Projection2D } from '../../core/camera';
import { DOOM_SHIELD_GLOW, DoomSceneCompositor, doomShieldGlow } from '../doomSceneBuilder';

describe("the earthen shield's glow on the player", () => {
  const state = (encounter: object) => ({ encounter }) as unknown as Parameters<typeof doomShieldGlow>[0];
  const doom = (visuals: object) => state({ kind: DOOM_KIND, state: {}, visuals });

  it('is the recorded white tint on the ticks the snapshot says the shield covered the player', () => {
    expect(doomShieldGlow(doom({ shieldGlow: true }))).toBe(DOOM_SHIELD_GLOW);
    expect(DOOM_SHIELD_GLOW).toEqual([0, 0, 106, 112]);
  });

  it('is off on every other tick, and in any other encounter', () => {
    expect(doomShieldGlow(doom({ shieldGlow: false }))).toBeNull();
    expect(doomShieldGlow(doom({}))).toBeNull();
    expect(doomShieldGlow(state({ kind: 'lobby', state: {}, visuals: { shieldGlow: true } }))).toBeNull();
  });

  it("is drawn by the Doom's own scene", () => {
    const scene = encounterScene(DOOM_KIND, DoomSceneCompositor);
    expect(scene['playerColorOverride'](doom({ shieldGlow: true }) as never)).toBe(DOOM_SHIELD_GLOW);
    expect(scene['playerColorOverride'](doom({ shieldGlow: false }) as never)).toBeNull();
    scene.dispose();
  });
});

describe('Doom Delve 8 Guide plugin', () => {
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

  /** The words and numbers the guide writes over the floor. */
  function written(
    scene: DoomSceneCompositor,
    state: SimulationState,
    showDoomDelveGuide = true,
    doomLearn: DelveLearn | null = null,
  ): string[] {
    const context = {
      simulationState: state,
      events: [],
      interpolatedTick: state.currentTick,
      speedMultiplier: 1,
      options: { ...SCENE_OPTIONS, renderMode: '2d' as const, showDoomDelveGuide, doomLearn },
      interaction: { hoveredTile: null, targetTile: null },
    };
    const queue = scene.build(context, projection, { width: 800, height: 600, dpr: 1 });
    return (queue.tickCounters ?? []).filter(({ key }) => key?.startsWith('click-cue-')).map(({ text }) => text);
  }

  /** The first tick on which the state is as `wanted`, the player making each click as it comes due. */
  function until(wanted: (state: SimulationState) => boolean): SimulationState {
    const player = new DelvePlayer(startDoomRun({ seed: 1, mechanics: { infiniteHealth: true } }).engine);
    for (let count = 0; count < 200; count++) {
      const { state } = player;
      if (wanted(state)) return state;
      for (const input of doomDelveInputs(state)) player.send(input);
      player.advance();
    }
    throw new Error('Never came');
  }
  const cuesOf = (state: SimulationState) => doomDelveCues(state) ?? [];

  it('says what the click due is for, then only counts the next one down, and draws nothing while off', () => {
    const scene = encounterScene(DOOM_KIND, DoomSceneCompositor);
    const state = until((at) => cuesOf(at)[0]?.ticks === 0 && cuesOf(at).length > 1);
    const [due, next] = cuesOf(state);
    expect(written(scene, state)).toEqual([due.label, String(next.ticks)]);
    expect(written(scene, state, false)).toEqual([]);
    scene.dispose();
  });

  it('counts the first click down beside its reason, and says to wait when there is none', () => {
    const scene = encounterScene(DOOM_KIND, DoomSceneCompositor);
    expect(
      written(
        scene,
        until((at) => doomDelveCues(at)?.length === 0),
      ),
    ).toEqual(['Wait']);
    const coming = until((at) => cuesOf(at)[0]?.ticks > 0);
    const [{ label, ticks }] = cuesOf(coming);
    expect(written(scene, coming)[0]).toBe(`${label} ${ticks}`);
    scene.dispose();
  });

  it('writes only what Learn mode leaves of the guide', () => {
    const scene = encounterScene(DOOM_KIND, DoomSceneCompositor);
    const state = until((at) => cuesOf(at)[0]?.ticks === 0);
    const learn = new DelveLearn();
    vi.spyOn(learn, 'cues').mockReturnValue(null);
    expect(written(scene, state, true, learn)).toEqual([]);
    expect(learn.cues).toHaveBeenCalledWith(state, cuesOf(state));
    scene.dispose();
  });

  it('holds the cue still when the click it asks for is made, until the tick acts on it', () => {
    const scene = encounterScene(DOOM_KIND, DoomSceneCompositor);
    const state = until((at) => {
      const [cue] = cuesOf(at);
      return cue?.ticks === 0 && cue.target.kind === 'npc' && cue.weapon === at.playerEquipment.weapon;
    });
    const before = written(scene, state);
    const [{ target }] = cuesOf(state);
    const clicked = { ...state, attackTarget: target.kind === 'npc' ? target.npcId : null };
    expect(doomDelveCues(clicked)).not.toEqual(doomDelveCues(state));
    expect(written(scene, clicked)).toEqual(before);
    scene.dispose();
  });
});
