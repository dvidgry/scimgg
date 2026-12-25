/**
 * A player at the keyboard for the Delve 8 Guide's suites: it sends inputs to the engine as the app's handlers do
 * (a click on a tile drops the attack, a walk ends where it was clicked), and keeps the damage taken by its source.
 */
import { type DoomSnapshot, isDoomSnapshot } from '../../../core/encounters/snapshot';
import type { SimulationEngine } from '../../../core/SimulationEngine';
import type { Coordinate, SimulationState } from '../../../types/simulation';
import { DOOM_STARTING_ACID_DEFAULT, DOOM_STARTING_ACID_KEY } from '../controls';
import type { DelveInput } from '../delveAutoplay';
import { type DelveCue, doomDelveCues } from '../delveGuide';
import { startDoomRun } from '../trace';

export interface DelveHit {
  readonly tick: number;
  readonly source: string;
  readonly damage: number;
  readonly prayed: boolean | null;
}

export class DelvePlayer {
  readonly hits: DelveHit[] = [];
  private walkTarget: Coordinate | null = null;

  constructor(readonly engine: SimulationEngine) {}

  get state(): SimulationState {
    return this.engine.getState();
  }

  send(input: DelveInput): void {
    const { engine } = this;
    switch (input.type) {
      case 'protect':
        engine.applyAction({ type: 'protectionPrayer', prayer: input.prayer });
        break;
      case 'boost':
        engine.applyAction({ type: 'offensivePrayer', prayer: input.prayer });
        break;
      case 'use':
        engine.applyAction({ type: 'itemAction', inventoryIndex: input.inventoryIndex });
        break;
      case 'equip': {
        const slot = engine.getItemEquipSlot(input.itemId);
        if (slot === null) throw new Error(`Item ${input.itemId} cannot be worn`);
        engine.applyAction({
          type: 'equipFromInventory',
          inventoryIndex: input.inventoryIndex,
          itemId: input.itemId,
          slot,
        });
        break;
      }
      case 'click':
        if (input.target.kind === 'npc') {
          engine.applyAction({ type: 'attackTarget', targetId: input.target.npcId });
          this.walkTarget = null;
        } else {
          engine.applyAction({ type: 'attackTarget', targetId: null });
          this.walkTarget = [...input.target.tile];
        }
    }
  }

  /** Runs one tick; false once the run has ended. */
  advance(): boolean {
    const { engine } = this;
    const before = engine.currentTick;
    engine.advanceTick(this.walkTarget ?? engine.getState().playerPosition);
    if (engine.currentTick === before) return false;
    const state = engine.getState();
    const { walkTarget } = this;
    if (engine.didLastTickDiscardWalkTarget()) this.walkTarget = null;
    else if (walkTarget && state.playerPosition[0] === walkTarget[0] && state.playerPosition[1] === walkTarget[1])
      this.walkTarget = null;
    for (const hit of engine.getDamageHistory()) {
      if (hit.tick !== state.currentTick || hit.targetId !== 'player') continue;
      this.hits.push({
        tick: hit.tick,
        source: String(hit.source),
        damage: hit.effectiveDamage,
        prayed: hit.prayedCorrectly,
      });
    }
    return true;
  }
}

/** Well past the slowest fight, one with infinite health and wrong clicks. */
const FIGHT_LIMIT = 800;

/** What the method promises never to take. Acid and a larva reaching him cost a few hitpoints and are not in it. */
const AVOIDABLE: ReadonlySet<string> = new Set([
  'DoomBeam',
  'DoomTrample',
  'DoomCarSlam',
  'DoomShockwave',
  'DoomRockfall',
  'DoomLarvaExplosion',
]);

export const doomOf = (state: SimulationState): DoomSnapshot => {
  if (!isDoomSnapshot(state.encounter)) throw new TypeError('Not a Doom run');
  return state.encounter;
};
export const avoidable = (hits: readonly DelveHit[]) => hits.filter(({ source }) => AVOIDABLE.has(source));

export function newPlayer(
  seed: number,
  infiniteHealth: boolean,
  startingAcid = DOOM_STARTING_ACID_DEFAULT,
): DelvePlayer {
  const mechanics = { infiniteHealth, [DOOM_STARTING_ACID_KEY]: startingAcid };
  return new DelvePlayer(startDoomRun({ seed, mechanics }).engine);
}

type OnTick = (state: SimulationState, cues: readonly DelveCue[]) => void;

/** Plays to the kill, one `turn` a tick; returns whether the player saw him die. */
export function play(player: DelvePlayer, turn: OnTick): boolean {
  for (let count = 0; count < FIGHT_LIMIT; count++) {
    const { state } = player;
    const cues = doomDelveCues(state);
    if (!cues) return state.isAlive && doomOf(state).state.stage !== 'fight';
    turn(state, cues);
    if (!player.advance()) return false;
  }
  return false;
}
