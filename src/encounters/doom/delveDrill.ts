import { isDoomSnapshot } from '../../core/encounters/snapshot';
import type { SimulationState } from '../../types/simulation';
import { tileKey } from './arena';
import type { DoomJumpPhase } from './controls';
import { type DelveLearnView, PATTERN_NAMES } from './delveLearn';
import type { DelvePattern } from './delveLearnProgress';
import { DELVE_B, DELVE_B1 } from './delvePlanner';

/**
 * Repeats one part of delve 8 in the fight itself, by its restart and Practice's phase choices. A part that needs
 * something before it gets it played first: later throws and the burrow follow the placing of the rocks.
 */
export type DelveDrillId = 'boulders' | 'punish' | 'shield' | 'runs' | 'trees' | 'circuit';
export type DelveDrillStep = 'restart' | DoomJumpPhase;

export const DRILL_NAMES: Readonly<Record<DelveDrillId, string>> = {
  boulders: PATTERN_NAMES.boulders,
  punish: PATTERN_NAMES.punish,
  shield: 'Demonic shield',
  runs: PATTERN_NAMES.runs,
  trees: PATTERN_NAMES.trees,
  circuit: 'Rocks, burrow and trees',
};

/** From the end of a part to the next: time to read how it went. */
const PAUSE_TICKS = 3;
/** Each throw leaves two more rocks, so the floor is cleared after this many. */
const THROWS_A_FLOOR = 3;

type Part = DelvePattern | 'shield';

export class DelveDrill {
  /** Which time round this is, from 1. */
  round = 1;
  private lastTick = Number.NEGATIVE_INFINITY;
  private underWay: Part | null = null;
  private done: { readonly part: Part; readonly at: number } | null = null;
  private throwsHere = 0;
  private hasOpened = false;

  constructor(readonly id: DelveDrillId) {}

  /** What to do on this tick, if anything. Asked again on the same tick, nothing. */
  next(state: SimulationState, { note, prayers }: DelveLearnView): DelveDrillStep | null {
    const { encounter, currentTick } = state;
    if (!isDoomSnapshot(encounter) || currentTick === this.lastTick) return null;
    if (currentTick < this.lastTick) this.startOver();
    this.lastTick = currentTick;
    if (!state.isAlive || encounter.state.stage !== 'fight') return null;

    if ((this.id === 'trees' || this.id === 'shield') && !this.hasOpened) {
      this.hasOpened = true;
      return this.opening();
    }
    const part = encounter.state.phase === 'shield' ? 'shield' : (note?.pattern ?? null);
    if (this.underWay && part !== this.underWay) {
      if (this.isLast(this.underWay)) {
        this.round++;
        this.throwsHere++;
      }
      this.done ??= { part: this.underWay, at: currentTick };
    }
    this.underWay = part;
    // A step ends whatever he has under way, so one more throw begun by now is played out first.
    if (!this.done || note || prayers || currentTick < this.done.at + PAUSE_TICKS) return null;
    const { part: finished } = this.done;
    this.done = null;
    const { rocks } = encounter.visuals;
    const arePlaced = [DELVE_B, DELVE_B1].every(([x, y]) => rocks.some((rock) => tileKey(...rock) === tileKey(x, y)));
    return this.after(finished, arePlaced);
  }

  private opening(): DelveDrillStep {
    return this.id === 'shield' ? 'shield' : 'shockwaves';
  }

  private isLast(part: Part): boolean {
    return part === (this.id === 'circuit' ? 'trees' : this.id);
  }

  private after(part: Part, arePlaced: boolean): DelveDrillStep | null {
    // Without both rocks nothing that follows them can be practiced.
    if (part === 'boulders' && this.id !== 'boulders') {
      if (!arePlaced) return 'restart';
      return this.id === 'punish' ? 'opening' : 'burrow';
    }
    if (!this.isLast(part)) return null;
    if (this.id === 'trees' || this.id === 'shield') return this.opening();
    if (this.id !== 'punish') return 'restart';
    return this.throwsHere < THROWS_A_FLOOR ? 'opening' : 'restart';
  }

  private startOver(): void {
    this.underWay = null;
    this.done = null;
    this.throwsHere = 0;
    this.hasOpened = false;
  }
}
