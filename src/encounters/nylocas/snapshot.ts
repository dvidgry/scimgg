import type { NylocasLane } from '../../npcs/nylocas/constants';
import type { Coordinate } from '../../types/simulation';
import type { WeaponKey } from './arsenal';
import type { NylocasCast } from './casts';
import type { NylocasRole } from './controls';
import type { NylocasGoal } from './goals';

/** What the player should do about one Nylocas. */
export interface NylocasMark {
  readonly npcId: string;
  /** Its wave; a split's is the next one to spawn as it appears, which it counts against (`splitWave`). */
  readonly wave: number;
  readonly split: boolean;
  /** `now` and `next` are the player's; `mate` is a teammate's; `leave` goes on its own; `other` is nobody's yet. */
  readonly kind: 'now' | 'next' | 'mate' | 'leave' | 'other';
  readonly weapon?: WeaponKey;
  /** Ticks until the player can attack it. */
  readonly ticks: number;
  /** The one to click; the others are in the same attack's area. */
  readonly target: boolean;
  /** One of the method's calls, rather than fill. */
  readonly called: boolean;
}

/** The player's hit in words, for one that may not have spawned yet. */
export interface NylocasNextCall {
  readonly weapon: WeaponKey;
  readonly ticks: number;
  readonly wave: number;
  readonly lane: NylocasLane;
  readonly size: 1 | 2;
  readonly split: boolean;
  /** It changes style on its way in. */
  readonly flicker: boolean;
  /** How many the attack hits. */
  readonly targets: number;
  /** One of the method's calls, rather than fill. */
  readonly called: boolean;
  /** What in the room calls for the special. */
  readonly why?: string;
  /** A whole set goes on for it, not a quick switch. */
  readonly fullSwitch?: true;
  /** Ticks until a big's splits drop, of a style not known yet: somewhere to be, not something to hit. */
  readonly dropsIn?: number;
  /** Where to be for it. */
  readonly stand: Coordinate;
}

/** A teammate after the tick, for drawing. */
export interface NylocasBotState {
  readonly role: NylocasRole;
  /** Where the tick's movement started. */
  readonly previousTile: Coordinate;
  readonly tile: Coordinate;
  /** This tick's steps, ending on `tile`; empty when it stood. */
  readonly path: readonly Coordinate[];
  readonly facing: number;
  /** The weapon in its hands. */
  readonly weapon: WeaponKey;
  readonly targetId: string | null;
  readonly vengeance: boolean;
  /** What it attacked this tick. */
  readonly attackedId: string | null;
}

export interface NylocasPublicState {
  readonly role: NylocasRole;
  /** The boss spawn the room is played for. Absent in a recording made before there was a choice. */
  readonly goal?: NylocasGoal;
  /** The last wave spawned; 0 before the first. */
  readonly wave: number;
  readonly alive: number;
  readonly cap: number;
  /** The tick of the next spawn check; null once wave 31 is in. */
  readonly nextCheckTick: number | null;
  readonly stalls: readonly { readonly wave: number; readonly tick: number; readonly alive: number }[];
  /** When the boss would spawn, once the room is clear; null before that, and for a room not played from wave 1. */
  readonly bossTick: number | null;
  /** The player's calls so far. */
  readonly calls: { readonly hit: number; readonly missed: number };
  readonly marks: readonly NylocasMark[];
  readonly now: NylocasNextCall | null;
  readonly next: NylocasNextCall | null;
  readonly cast: NylocasCast | null;
  readonly bots: readonly NylocasBotState[];
}

export type NylocasVisuals = Record<string, never>;
