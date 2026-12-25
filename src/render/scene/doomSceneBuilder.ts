import { isDoomSnapshot } from '../../core/encounters/snapshot';
import { DOOM_KIND } from '../../encounters/doom/constants';
import { type DelveCue, doomDelveCues } from '../../encounters/doom/delveGuide';
import type { SimulationState } from '../../types/simulation';
import type { ColorOverride } from '../player/colorOverride';
import { configureEncounterScene } from './encounterSceneBuilder';
import { SceneCompositor } from './SceneCompositor';
import type { SceneBuilderFactory } from './sceneBuilderFactory';
import type { ClickCue, SceneOptions } from './types';

/**
 * The white tint on a player the earthen shield covers. Recorded (RSP-1164): the player's colour override
 * [0, 0, 106, 112], sent for 30 cycles on each tick the player began under the shield (4 of 4) and cleared on the
 * shield's other turns (20 of 20). Which ticks those are is the encounter's (`DoomVisuals.shieldGlow`).
 */
export const DOOM_SHIELD_GLOW: ColorOverride = [0, 0, 106, 112];

/** The common scene plus the earthen shield's glow on the player and the Delve 8 Guide's clicks. */
export class DoomSceneCompositor extends SceneCompositor {
  private delveCues: { readonly key: string; readonly cues: readonly DelveCue[] | null } | null = null;

  protected override playerColorOverride(simulationState: SimulationState): ColorOverride | null {
    return doomShieldGlow(simulationState);
  }

  /**
   * The Doom Delve 8 Guide plugin's clicks, planned once a tick: a click or a switch made while the tick shows
   * changes the state at once, and must not move the cue it answers before the tick acts on it.
   */
  protected override clickCues(simulationState: SimulationState, options: SceneOptions): readonly ClickCue[] | null {
    if (!options.showDoomDelveGuide) return null;
    const { currentTick, playerPosition, playerNextAttackTick, npcs, encounter, isAlive, introActive } =
      simulationState;
    const key = JSON.stringify([
      encounter.kind,
      currentTick,
      playerPosition,
      playerNextAttackTick,
      isAlive,
      introActive,
      npcs.map(({ id, alive, position }) => [id, alive, position]),
      isDoomSnapshot(encounter) ? [encounter.state.stage, encounter.visuals.upcoming] : null,
    ]);
    if (this.delveCues?.key !== key) this.delveCues = { key, cues: doomDelveCues(simulationState) };
    const { cues } = this.delveCues;
    return options.doomLearn ? options.doomLearn.cues(simulationState, cues) : cues;
  }
}

/** The glow on the player for the tick drawn: on while the snapshot says the shield covered them on it. */
export function doomShieldGlow(state: Pick<SimulationState, 'encounter'>): ColorOverride | null {
  const snapshot = state.encounter;
  return snapshot.kind === DOOM_KIND && snapshot.visuals.shieldGlow === true ? DOOM_SHIELD_GLOW : null;
}

export const createDoomSceneBuilder: SceneBuilderFactory = (options) =>
  configureEncounterScene(new DoomSceneCompositor(), options);
