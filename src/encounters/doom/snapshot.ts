import type { Coordinate } from '../../types/simulation';

/**
 * - `arrival`: delve 8 has opened and the Doom has not appeared yet
 * - `fight`: he is up
 * - `cleared`: he is dead, by a kill the encounter does not own the outcome of
 * - `complete`: delve 8 is cleared
 */
export type DoomStage = 'arrival' | 'fight' | 'cleared' | 'complete';
export type DoomPhase = 'normal' | 'shield' | 'burrow';
export type DoomChargeKind = 'melee' | 'shield' | 'burrow';
export type DoomAttackStyle = 'range' | 'magic' | 'melee';
export type DoomAttackName = 'standard' | 'tongue' | 'rock' | 'beam' | 'shockwave' | 'dash' | 'slam' | 'earth';

/**
 * The Doom's public per-tick payload. Plain, readonly, `structuredClone`-safe data: the replay
 * recorder clones it every frame.
 */
export interface DoomPublicState {
  readonly stage: DoomStage;
  readonly phase: DoomPhase;
  /** T0: the tick the Doom appears and can first be targeted. Null once he is gone. */
  readonly bossSpawnTick: number | null;
  readonly killTick: number | null;
  /** Demonic Charge stacks: one for each larva that reached him, three for a giant. A practice start opens with none. */
  readonly demonicCharge: number;
  /** The demonic shield's health while it is up. */
  readonly shieldHp: number | null;
  /** The beam charge in progress: when it started and when it fires if nothing stops it. */
  readonly charge: { readonly kind: DoomChargeKind; readonly startTick: number; readonly fireTick: number } | null;
  /** The Doom's most recent attack start, the cue a response is timed from. */
  readonly lastAttack: {
    readonly name: DoomAttackName;
    readonly style: DoomAttackStyle | null;
    readonly launchTick: number;
    readonly impactTick: number;
  } | null;
  /** The cardinal side acid sprays to on this delve. */
  readonly acidDirection: 'north' | 'east' | 'south' | 'west' | null;
  /** The tick protection prayers were last switched off by a shattering rock. */
  readonly prayersDisabledTick: number | null;
}

/** What the scene draws from state rather than from one-shot cues. */
export interface DoomVisuals {
  readonly acid: readonly Coordinate[];
  readonly rocks: readonly Coordinate[];
  /** The burrow hole's south-west tile once it has opened. */
  readonly hole: Coordinate | null;
  /** Tiles marked by falling debris, and the tick it lands. */
  readonly debris: readonly { readonly tile: Coordinate; readonly landTick: number }[];
  /** The eye the burrowed Doom dashes to. */
  readonly eye: Coordinate | null;
  /** Each acid pool's rotation, 0 to 3 quarter turns, in the order of `acid`. */
  readonly acidRotations?: readonly number[];
  /** Each rock's rotation, 0 to 3 quarter turns, in the order of `rocks`. */
  readonly rockRotations?: readonly number[];
  /** The latest camera shake: it runs from tick `from` to just before tick `until`. */
  readonly shake?: { readonly from: number; readonly until: number } | null;
  /** The earthen shield covered the player on this tick: the game tints them white for it. */
  readonly shieldGlow?: boolean;
  /** What he has under way that a player reads off the screen or counts. Absent in recordings from before it. */
  readonly upcoming?: DoomUpcoming;
}

/**
 * What is on its way, each on the tick it comes: for the Delve 8 Guide plugin (`delveGuide.ts`), which plans from
 * the published state alone. All of it is already rolled or follows from a fixed count. A standard orb is listed as he
 * attacks, before it is drawn: whatever reacts to one is to wait until a player could see it (`delveAutoplay.ts`).
 */
export interface DoomUpcoming {
  /** Projectiles still to land, a thrown rock's own included (its launch shows the first one's style). */
  readonly orbs: readonly { readonly style: DoomAttackStyle; readonly tick: number }[];
  /** When each rock still in the air shatters. */
  readonly shatters: readonly number[];
  /** Rocks falling as he burrows, by the tile their shadow is on. */
  readonly fallingRocks: readonly Coordinate[];
  /** When his next burrowed run starts; null while one is under way, or its slam still to come. */
  readonly nextRunTick: number | null;
  /** Burrowed runs still to start. */
  readonly runsLeft: number;
  readonly slamTick: number | null;
  /** The shockwaves still to land. */
  readonly waves: readonly number[];
  /** The volatile earth the player has attacked this volley, in order: the shield walks to the first. */
  readonly earthAttacked: readonly Coordinate[];
  /** Larvae that the hits in the air will kill. */
  readonly dyingLarvae: readonly string[];
}
