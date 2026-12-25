import { type DoomSnapshot, isDoomSnapshot } from '../../core/encounters/snapshot';
import type { Coordinate, SimulationState } from '../../types/simulation';
import { DOOM_SHOCKWAVE_AFTER_EARTH_TICKS } from './constants';
import { callNow, type DelveCallStrip, PRAYER_CALL } from './delveCall';
import { type DelveCue, doomDelvePlan } from './delveGuide';
import {
  afterAttempt,
  DELVE_PATTERNS,
  type DelveHelp,
  type DelveLearnProgress,
  type DelvePattern,
  NEW_DELVE_LEARN_PROGRESS,
  type PatternProgress,
} from './delveLearnProgress';
import { DELVE_B, DELVE_B1, runDrawnBy, sameTile, tileDistance } from './delvePlanner';
import type { DoomAttackStyle } from './snapshot';

/**
 * Learn mode of the Delve 8 Guide: the clicks of the fight as five patterns, each counted from something the player
 * sees. It judges every pattern played and takes that pattern's help away as it is got right, until it is played
 * unaided. A count is the tick shown as the click is
 * made; the player hears it as a call, a word a tick (`delveCall.ts`, docs/encounters/doom-delve-8-method.md).
 */
export const PATTERN_NAMES: Readonly<Record<DelvePattern, string>> = {
  boulders: 'Placing the rocks',
  punish: 'Later rock throws',
  runs: 'Burrow',
  trees: 'Trees and waves',
  prayers: 'Rock prayers',
};

/** One click of a pattern, by the count shown as it is made. */
export interface DelveBeat {
  readonly at: number;
  /** Its word in the call (`delveCall.ts`). */
  readonly word: string;
  readonly click: string;
  readonly isForCharge?: true;
}

/** What starts a count, and the clicks counted from it. */
export interface Rhythm {
  readonly cue: string;
  /** What he does that is counted from, where no click falls on it. */
  readonly cues?: readonly { readonly at: number; readonly word: string }[];
  readonly beats: readonly DelveBeat[];
}

export const ATTACKS: Rhythm = {
  cue: 'He attacks',
  cues: [0, 4, 8, 12].map((at) => ({ at, word: 'attack' })),
  beats: [
    { at: 3, word: 'pray', click: 'Pray against the first orb' },
    { at: 7, word: 'pray', click: 'Pray against the second' },
    { at: 11, word: 'pray', click: 'Pray against the third' },
  ],
};
export const BOULDERS: Rhythm = {
  cue: 'He throws a rock',
  beats: [
    { at: 0, word: 'B', click: 'Click B' },
    { at: 5, word: 'B1', click: 'Click B1, as the first rock shatters' },
    { at: 8, word: 'dodge', click: 'Step off B1: a rock lands there' },
    { at: 10, word: 'hit', click: 'If he is charging, hit him with the halberd', isForCharge: true },
  ],
};
export const PUNISH: Rhythm = {
  cue: 'He throws a rock',
  beats: [
    { at: 3, word: 'hit', click: 'If he charges, hit him with the halberd', isForCharge: true },
    { at: 6, word: 'dodge', click: 'Step off your tile: a rock lands there' },
    { at: 9, word: 'dodge', click: 'Step off again for the second' },
  ],
};
export const TREES: Rhythm = {
  cue: 'The trees are up',
  beats: [
    { at: 0, word: 'tree', click: 'Hit a tree far from the one you will wait at' },
    { at: 15, word: 'tree', click: 'Hit the tree you wait at' },
    { at: 19, word: 'shield', click: 'Get under the shield, and walk with it' },
  ],
};
const COVER: Readonly<Record<string, string>> = {
  D1: 'Get out of his way, behind the B1 rock',
  D2: 'Get out of his way, toward D3',
};
/** From his dive, and from each slam, to the click away from where he was drawn. */
const LEAVE_AFTER_DIVE = 7;
const LEAVE_AFTER_SLAM = 3;

const MARK = /^D\d$/;

export const runRhythm = (first: boolean, mark: string): Rhythm => ({
  cue: first ? 'He burrows' : 'He slams',
  beats: [
    { at: 0, word: MARK.test(mark) ? mark : 'lure', click: `Click ${mark}, and stand there` },
    {
      at: first ? LEAVE_AFTER_DIVE : LEAVE_AFTER_SLAM,
      word: 'hide',
      click: COVER[mark] ?? 'Get out of his way, behind a rock',
    },
  ],
});

/**
 * A rock throw's six orbs, one a tick from the tick after the second rock shatters: the first, third, fourth and
 * sixth in the style of the rock thrown. Each is prayed against on the tick before it lands, and the shatter on 9
 * has switched prayers off, so the first is clicked whatever was up. The fourth is the third's again: it is up
 * already, and a click would switch it off.
 */
const FIRST_ROCK_PRAYER = 9;
const IS_THROWN_STYLE = [true, false, true, true, false, true];
export type RockStyle = Exclude<DoomAttackStyle, 'melee'>;

export interface PrayerBeat {
  readonly at: number;
  readonly style: RockStyle;
  /** Up already from the beat before, and to be left alone. */
  readonly isHeld: boolean;
}

export const rockPrayers = (thrown: RockStyle): readonly PrayerBeat[] =>
  IS_THROWN_STYLE.map((isThrown, index) => ({
    at: FIRST_ROCK_PRAYER + index,
    style: isThrown ? thrown : thrown === 'range' ? 'magic' : 'range',
    isHeld: isThrown === IS_THROWN_STYLE[index - 1],
  }));

/** The guide's labels for clicks on an NPC that belong to a pattern. Its tiles all do. */
const PATTERN_TARGETS: ReadonlySet<string> = new Set(['Punish', '1st earth', '2nd earth']);

/** The swing is late with this long left before the beam: the guide then steps in while there is time for it. */
const SWING_LATE_BEFORE_BEAM = 2;
/** A swing that lands before this has his next rocks shatter as the last orb of these lands. */
const SWING_LANDS_FROM = 5;
const SECOND_TREE = { from: 15, until: 17 } as const;
/** From a throw to its second rock landing. */
const ROCKS_DOWN = 12;
/** From one plain attack of his to the next. */
const BAR_TICKS = 4;
/** How long the outcome of a pattern stays up. */
const RESULT_TICKS = 6;

export interface DelveAttempt {
  readonly pattern: DelvePattern;
  readonly help: DelveHelp;
  /** What went wrong, or null when it was got right. */
  readonly miss: string | null;
}

export interface DelveLearnNote {
  readonly pattern: DelvePattern;
  readonly rhythm: Rhythm;
  readonly isCharged: boolean;
  readonly count: number;
  readonly help: DelveHelp;
  readonly miss: string | null;
}

/** A throw's prayers under way, which run beside the clicks. */
export interface DelvePrayerNote {
  readonly count: number;
  readonly beats: readonly PrayerBeat[];
  readonly help: DelveHelp;
  readonly miss: string | null;
}

export interface DelveLearnView {
  /** The pattern under way, or null. */
  readonly note: DelveLearnNote | null;
  readonly prayers: DelvePrayerNote | null;
  /** This tick's word and those after it. */
  readonly call: DelveCallStrip | null;
  /** The patterns just finished, and what the help with each is from now on. */
  readonly results: readonly DelveResult[];
  /** Once the fight is over, every pattern judged in it. */
  readonly summary: readonly DelveAttempt[] | null;
}

export type DelveResult = DelveAttempt & { readonly next: PatternProgress };

interface PrayerAttempt {
  readonly pattern: 'prayers';
  readonly startTick: number;
  readonly beats: readonly PrayerBeat[];
  readonly help: DelveHelp;
  isJudged: boolean;
  miss: string | null;
}

interface Attempt {
  /** Prayers are followed beside it. */
  readonly pattern: Exclude<DelvePattern, 'prayers'>;
  readonly startTick: number;
  readonly help: DelveHelp;
  /** False once something other than the player decides it: auto mode, or a fight off the circuit. */
  isJudged: boolean;
  rhythm: Rhythm;
  /** A throw he charges a beam after, which is to be hit for. He does not after every one. */
  readonly isCharged: boolean;
  /** The tick its counts are from. */
  from: number;
  miss: string | null;
  /** Runs: the lure asked for before the run to come. */
  lure: {
    readonly mark: string;
    readonly corner: Coordinate;
    readonly centre: Coordinate;
    readonly byTick: number;
  } | null;
}

const EMPTY: DelveLearnView = { note: null, prayers: null, call: null, results: [], summary: null };
const ORB_NAME: Readonly<Record<RockStyle, string>> = { range: 'Ranged', magic: 'Magic' };
const prayerMiss = ({ style, isHeld }: PrayerBeat) =>
  `${ORB_NAME[style]} orb hit: ${isHeld ? 'leave your prayer alone on "wait"' : `missed "${PRAYER_CALL[style]}"`}`;
const ticks = (count: number) => `${count} ${count === 1 ? 'tick' : 'ticks'}`;
const tiles = (count: number) => `${count} ${count === 1 ? 'tile' : 'tiles'}`;

const isRunOver = ({ isAlive, encounter }: SimulationState): boolean =>
  !isAlive ||
  (isDoomSnapshot(encounter) && (encounter.state.stage === 'cleared' || encounter.state.stage === 'complete'));

/** How a pattern went over a whole fight, for its end screen. */
export interface DelveLesson {
  readonly name: string;
  readonly score: string;
  readonly misses: readonly string[];
}

export function delveLessons(attempts: readonly DelveAttempt[]): readonly DelveLesson[] {
  return DELVE_PATTERNS.flatMap((pattern) => {
    const made = attempts.filter((attempt) => attempt.pattern === pattern);
    if (made.length === 0) return [];
    const right = made.filter(({ miss }) => miss === null);
    const unaided = right.filter(({ help }) => help === 'recall').length;
    return {
      name: PATTERN_NAMES[pattern],
      score: `${right.length} of ${made.length} right, ${unaided} unaided`,
      misses: [...new Set(made.flatMap(({ miss }) => miss ?? []))],
    };
  });
}

export class DelveLearn {
  private attempt: Attempt | null = null;
  private attempts: DelveAttempt[] = [];
  private prayers: PrayerAttempt | null = null;
  private results: readonly { readonly at: number; readonly shown: DelveResult }[] = [];
  private lastTick = Number.NEGATIVE_INFINITY;
  private lastPhase: string | null = null;
  /** Ticks have gone back since the player last had the clicks. */
  private isOtherRun = false;
  private lastView: DelveLearnView = EMPTY;
  /** Whether the player makes the clicks: auto mode and replays are shown everything and judge nothing. */
  isPlayer = true;

  constructor(private known: DelveLearnProgress = NEW_DELVE_LEARN_PROGRESS) {}

  get progress(): DelveLearnProgress {
    return this.known;
  }

  /** Takes up progress changed elsewhere: settings reset or loaded. */
  set progress(known: DelveLearnProgress) {
    this.known = known;
  }

  /** Reads a tick the first time it is shown; asked again on the same tick it answers the same. */
  view(state: SimulationState): DelveLearnView {
    const { currentTick } = state;
    if (currentTick === this.lastTick) return this.lastView;
    if (currentTick < this.lastTick) {
      this.attempt = null;
      this.prayers = null;
      this.results = [];
      this.lastPhase = null;
      this.isOtherRun = true;
    }
    // A replay goes back over the run and leaves its summary for the end screen it returns to.
    if (this.isOtherRun && this.isPlayer) {
      this.isOtherRun = false;
      if (!isRunOver(state)) this.attempts = [];
    }
    // Ticks that never showed could hold anything: what was under way is left unjudged.
    if (currentTick > this.lastTick + 1) {
      this.attempt = null;
      this.prayers = null;
    }
    this.lastTick = currentTick;
    this.lastView = this.read(state);
    return this.lastView;
  }

  /** The guide's clicks less those the player is to know, or null to draw nothing. */
  cues(state: SimulationState, cues: readonly DelveCue[] | null): readonly DelveCue[] | null {
    const { note } = this.view(state);
    if (!cues || !note || note.help === 'show') return cues;
    const left = cues.filter(({ target, label }) => target.kind === 'npc' && !PATTERN_TARGETS.has(label));
    // Not an empty list: "Wait" would tell.
    return left.length > 0 ? left : null;
  }

  private read(state: SimulationState): DelveLearnView {
    const { encounter, currentTick } = state;
    if (!isDoomSnapshot(encounter)) return EMPTY;
    if (this.attempt) this.judge(this.attempt, state, encounter);
    if (this.prayers) this.judgePrayers(this.prayers, state);
    if (isRunOver(state)) {
      // Killed by a pattern is a miss of it; a fight that ends in the middle of one says nothing about it.
      if (this.attempt?.miss) this.finish(this.attempt, currentTick);
      if (this.prayers?.miss) this.finish(this.prayers, currentTick);
      this.attempt = null;
      this.prayers = null;
      return { ...EMPTY, summary: this.attempts };
    }
    if (!this.attempt) this.attempt = this.begin(state, encounter);
    this.prayers ??= this.beginPrayers(state, encounter);
    this.lastPhase = encounter.state.phase;
    const { attempt, prayers } = this;
    const shown = {
      note: attempt && {
        pattern: attempt.pattern,
        rhythm: attempt.rhythm,
        isCharged: attempt.isCharged,
        count: currentTick - attempt.from,
        help: attempt.miss !== null || !attempt.isJudged ? 'show' : attempt.help,
        miss: attempt.miss,
      },
      prayers: prayers && {
        count: currentTick - prayers.startTick,
        beats: prayers.beats,
        help: prayers.miss !== null || !prayers.isJudged ? 'show' : prayers.help,
        miss: prayers.miss,
      },
    };
    const { stage, lastAttack } = encounter.state;
    const since = lastAttack?.name === 'standard' ? currentTick - lastAttack.launchTick : BAR_TICKS;
    return {
      ...shown,
      call: callNow({
        ...shown,
        attacks: ATTACKS,
        sinceAttack: stage === 'fight' && since < BAR_TICKS ? since : null,
        prayerHelp: this.isPlayer ? this.known.prayers.help : 'show',
      }),
      results: this.results.filter(({ at }) => currentTick < at + RESULT_TICKS).map(({ shown }) => shown),
      summary: null,
    };
  }

  private begin(state: SimulationState, { state: doom, visuals }: DoomSnapshot): Attempt | null {
    const { currentTick } = state;
    const { upcoming } = visuals;
    if (doom.stage !== 'fight' || !upcoming) return null;
    const start = (pattern: Attempt['pattern'], rhythm: Rhythm, isJudged = true): Attempt => ({
      pattern,
      startTick: currentTick,
      help: this.isPlayer ? this.known[pattern].help : 'show',
      isJudged: isJudged && this.isPlayer,
      isCharged: doom.charge?.kind === 'melee',
      rhythm,
      from: currentTick,
      miss: null,
      lure: null,
    });

    if (doom.phase === 'burrow') {
      if (this.lastPhase === 'burrow' || this.lastPhase === null) return null;
      return this.nextRun(start('runs', runRhythm(true, 'D1')), state, true);
    }
    const [firstWave] = upcoming.waves;
    if (firstWave !== undefined)
      return currentTick === firstWave - DOOM_SHOCKWAVE_AFTER_EARTH_TICKS ? start('trees', TREES) : null;
    if (doom.lastAttack?.name !== 'rock' || doom.lastAttack.launchTick !== currentTick) return null;
    const marks = doomDelvePlan(state)?.boulders.map(({ mark }) => mark) ?? [];
    if (marks.length === 2) return start('boulders', BOULDERS);
    // One of the two up already, or lost: the guide shows it, and it is no pattern to learn.
    return marks.length === 0 ? start('punish', PUNISH) : null;
  }

  private beginPrayers({ currentTick }: SimulationState, { state: doom }: DoomSnapshot): PrayerAttempt | null {
    const { stage, lastAttack } = doom;
    if (stage !== 'fight' || lastAttack?.name !== 'rock' || lastAttack.launchTick !== currentTick) return null;
    const { style } = lastAttack;
    if (style === null || style === 'melee') return null;
    return {
      pattern: 'prayers',
      startTick: currentTick,
      beats: rockPrayers(style),
      help: this.isPlayer ? this.known.prayers.help : 'show',
      isJudged: this.isPlayer,
      miss: null,
    };
  }

  private judgePrayers(prayers: PrayerAttempt, state: SimulationState): void {
    if (!this.isPlayer) prayers.isJudged = false;
    // An orb is landing on this tick if it was to be prayed against on the last.
    const count = state.currentTick - prayers.startTick - 1;
    const beat = prayers.beats.find(({ at }) => at === count);
    if (beat && isHitUnprayed(state)) prayers.miss ??= prayerMiss(beat);
    if (count < prayers.beats[prayers.beats.length - 1].at) return;
    this.finish(prayers, state.currentTick);
    this.prayers = null;
  }

  /** Counts afresh for the run to come. Off the circuit its tile cannot be known by heart, so it is only shown. */
  private nextRun(attempt: Attempt, state: SimulationState, isFirst: boolean): Attempt {
    const lure = doomDelvePlan(state)?.lure;
    attempt.from = state.currentTick;
    attempt.lure = lure?.mark ? { ...lure, mark: lure.mark } : null;
    attempt.rhythm = runRhythm(isFirst, lure?.mark ?? 'the lure tile');
    if (!lure?.mark && attempt.miss === null) attempt.isJudged = false;
    return attempt;
  }

  private judge(attempt: Attempt, state: SimulationState, snapshot: DoomSnapshot): void {
    if (!this.isPlayer) attempt.isJudged = false;
    const count = state.currentTick - attempt.startTick;
    const { miss, isDone } = JUDGES[attempt.pattern](attempt, count, state, snapshot);
    attempt.miss ??= miss;
    if (isDone) {
      this.finish(attempt, state.currentTick);
      this.attempt = null;
    } else if (attempt.pattern === 'runs') this.followRuns(attempt, state, snapshot);
  }

  private followRuns(attempt: Attempt, state: SimulationState, { state: doom, visuals }: DoomSnapshot): void {
    const slammed = doom.lastAttack?.name === 'slam' && doom.lastAttack.launchTick === state.currentTick;
    if (slammed && (visuals.upcoming?.runsLeft ?? 0) > 0) this.nextRun(attempt, state, false);
    else if (attempt.lure && state.currentTick < attempt.lure.byTick) {
      // Its advice for the third run turns on where the player is.
      const lure = doomDelvePlan(state)?.lure;
      if (lure?.mark && lure.byTick === attempt.lure.byTick) attempt.lure = { ...lure, mark: lure.mark };
    }
  }

  private finish({ pattern, help, miss, isJudged }: Attempt | PrayerAttempt, at: number): void {
    if (!isJudged) return;
    const made = { pattern, help, miss };
    const next = afterAttempt(this.known[pattern], miss === null);
    this.known = { ...this.known, [pattern]: next };
    this.attempts = [...this.attempts, made];
    this.results = [...this.results.filter(({ shown }) => shown.pattern !== pattern), { at, shown: { ...made, next } }];
  }
}

// --- What counts as right --------------------------------------------------------------------------------

type Judge = (
  attempt: Attempt,
  count: number,
  state: SimulationState,
  snapshot: DoomSnapshot,
) => { readonly miss: string | null; readonly isDone: boolean };

/** What a hit on the player this tick says about the pattern under way. */
function hitBy({ damageHistory, currentTick }: SimulationState, reasons: Readonly<Record<string, string>>) {
  for (const { tick, targetId, source, effectiveDamage } of damageHistory) {
    if (tick === currentTick && targetId === 'player' && effectiveDamage > 0 && reasons[source]) return reasons[source];
  }
  return null;
}

/** Whether one of his orbs landed on the player this tick with the wrong prayer up, or none. */
const isHitUnprayed = ({ damageHistory, currentTick }: SimulationState): boolean =>
  damageHistory.some(
    ({ tick, targetId, source, prayedCorrectly }) =>
      tick === currentTick && targetId === 'player' && source === 'DoomOfMokhaiotl' && prayedCorrectly === false,
  );

const ROCK_HITS = { DoomRockfall: 'A rock landed on you: step off sooner', DoomBeam: 'No hit on him before his beam' };

function swing(
  { startTick, isCharged }: Attempt,
  { currentTick }: SimulationState,
  { state: { charge } }: DoomSnapshot,
) {
  if (!isCharged) return { isDone: true, miss: null };
  const isCharging = charge?.kind === 'melee';
  const count = currentTick - startTick;
  if (!isCharging) return { isDone: true, miss: count < SWING_LANDS_FROM ? 'Halberd too early' : null };
  return { isDone: false, miss: currentTick > charge.fireTick - SWING_LATE_BEFORE_BEAM ? 'Halberd late' : null };
}

/** Where the player is to have ended the tick before each rock shatters. */
const BOULDER_STANDS = [
  { by: 5, tile: DELVE_B, mark: 'B' },
  { by: 8, tile: DELVE_B1, mark: 'B1' },
] as const;

const JUDGES: Readonly<Record<Attempt['pattern'], Judge>> = {
  boulders(attempt, count, state, snapshot) {
    const plan = BOULDER_STANDS.find(({ by }) => by === count);
    const away = plan ? tileDistance(state.playerPosition, plan.tile) : 0;
    const swung = swing(attempt, state, snapshot);
    return {
      miss:
        hitBy(state, ROCK_HITS) ??
        (plan && away > 0 ? `${tiles(away)} from ${plan.mark}: click it on its beat` : swung.miss),
      isDone: count >= ROCKS_DOWN && swung.isDone,
    };
  },
  punish(attempt, count, state, snapshot) {
    const swung = swing(attempt, state, snapshot);
    return { miss: hitBy(state, ROCK_HITS) ?? swung.miss, isDone: count >= ROCKS_DOWN && swung.isDone };
  },
  runs({ lure }, _count, state, { state: doom }) {
    const hit = hitBy(state, { DoomTrample: 'In his way as he ran', DoomCarSlam: 'No rock between you and his slam' });
    let miss = hit;
    if (miss === null && lure && state.currentTick === lure.byTick) {
      const { centre } = runDrawnBy(lure.corner, state.playerPosition);
      if (!sameTile(centre, lure.centre)) miss = `Not on ${lure.mark} as he chose his run`;
    }
    return { miss, isDone: doom.phase !== 'burrow' };
  },
  trees(_attempt, count, state, { visuals: { upcoming } }) {
    const attacked = upcoming?.earthAttacked.length ?? 0;
    let miss = hitBy(state, { DoomShockwave: 'A wave hit you outside the shield' });
    if (miss === null && attacked > 1 && count < SECOND_TREE.from)
      miss = `Second tree ${ticks(SECOND_TREE.from + 1 - count)} early`;
    if (miss === null && attacked < 2 && count === SECOND_TREE.until + 1) miss = 'Second tree late';
    return { miss, isDone: (upcoming?.waves.length ?? 0) === 0 };
  },
};
