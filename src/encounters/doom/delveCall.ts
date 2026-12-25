import type { MetronomeBeat } from '../../audio/metronomeSound';
import type { DelvePrayerNote, PrayerBeat, Rhythm } from './delveLearn';
import type { DelveHelp } from './delveLearnProgress';

/**
 * The fight said aloud, a word a tick: the click to make, or the count since the last one. "B, 2, 3, 4, 5, B1, 2, 3,
 * dodge, mage, range, mage, wait, range, mage."
 */
export interface DelveCall {
  readonly words: readonly string[];
  /** `cue`: what he does, to count from. `hold`: a beat on which a click would undo the last. */
  readonly kind: 'click' | 'double' | 'cue' | 'hold' | 'count';
}

/** The metronome's sound for a word. */
export const beatOf = ({ kind }: DelveCall): MetronomeBeat => (kind === 'click' || kind === 'double' ? kind : 'tick');

interface CallStep {
  readonly at: number;
  readonly word: string;
  readonly kind: 'click' | 'cue' | 'hold';
}

/** The words of a part, from its first tick on. */
export type CallSheet = (count: number) => DelveCall;

export const PRAYER_CALL = { magic: 'mage', range: 'range' } as const;
/** From a throw to each of its rocks shattering, where it lands on whoever stays. */
export const SHATTERS = [6, 9] as const;

/** In place of a word: what is to be clicked, less which; or, beside a part still helped with, only that it is due. */
const hide = (word: string, help: DelveHelp, prompt: string) =>
  help === 'show' ? word : help === 'prompt' ? prompt : '?';

export function callSheet(steps: readonly CallStep[]): CallSheet {
  return (count) => {
    const due = steps.filter(({ at }) => at === count);
    const clicks = due.filter(({ kind }) => kind === 'click');
    if (clicks.length > 0) {
      return { words: clicks.map(({ word }) => word), kind: clicks.length > 1 ? 'double' : 'click' };
    }
    if (due.length > 0) return { words: [due[0].word], kind: due[0].kind === 'hold' ? 'hold' : 'cue' };
    const last = Math.max(...steps.filter(({ at }) => at < count).map(({ at }) => at));
    return { words: [Number.isFinite(last) ? String(count - last + 1) : ''], kind: 'count' };
  };
}

/** The clicks of a rhythm. The halberd is only for a throw he charges a beam after. */
export function clickSteps({ beats, cues = [] }: Rhythm, isCharged: boolean, help: DelveHelp): readonly CallStep[] {
  return [
    ...cues.map(({ at, word }): CallStep => ({ at, word, kind: 'cue' })),
    ...beats
      .filter(({ isForCharge }) => isCharged || !isForCharge)
      .map(({ at, word }): CallStep => ({ at, word: hide(word, help, 'click'), kind: 'click' })),
  ];
}

/** A throw's prayers, `from` being the count it is thrown on. */
export function prayerSteps(beats: readonly PrayerBeat[], from: number, help: DelveHelp): readonly CallStep[] {
  return [
    { at: from, word: 'throw', kind: 'cue' },
    ...beats.map(
      ({ at, style, isHeld }): CallStep => ({
        at: from + at,
        word: isHeld ? 'wait' : hide(PRAYER_CALL[style], help, 'pray'),
        kind: isHeld ? 'hold' : 'click',
      }),
    ),
  ];
}

/** The steps off his rocks when he throws them among the trees, where no rhythm of clicks has them. */
export const dodgeSteps = (from: number, help: DelveHelp): readonly CallStep[] =>
  SHATTERS.map((at) => ({ at: from + at, word: hide('dodge', help, 'click'), kind: 'click' }));

interface Now {
  readonly note: {
    readonly pattern: string;
    readonly rhythm: Rhythm;
    readonly count: number;
    readonly isCharged: boolean;
    readonly help: DelveHelp;
  } | null;
  readonly prayers: DelvePrayerNote | null;
  /** Ticks since his last plain attack, while its orb is on the way. */
  readonly sinceAttack: number | null;
  readonly attacks: Rhythm;
  /** How well single prayers are to be known: they are not judged, and go with the throws'. */
  readonly prayerHelp: DelveHelp;
}

/** The call a tick back, and as many on, or null when nothing is to be said. */
export interface DelveCallStrip {
  readonly calls: readonly DelveCall[];
  /** Which of them is now. */
  readonly now: number;
}
const AHEAD = 6;

export function callNow({ note, prayers, sinceAttack, attacks, prayerHelp }: Now): DelveCallStrip | null {
  const isKnown = (help: DelveHelp | undefined) => help === undefined || help === 'recall';
  if (!note && !prayers) {
    if (sinceAttack === null || isKnown(prayerHelp)) return null;
    return strip(callSheet(clickSteps(attacks, false, 'show')), sinceAttack, 0);
  }
  if (isKnown(note?.help) && isKnown(prayers?.help)) return null;
  const count = note?.count ?? prayers?.count ?? 0;
  const thrownAt = prayers ? count - prayers.count : 0;
  return strip(
    callSheet([
      ...(prayers ? prayerSteps(prayers.beats, thrownAt, prayers.help) : []),
      ...(note ? clickSteps(note.rhythm, note.isCharged, note.help) : []),
      ...(note?.pattern === 'trees' && prayers ? dodgeSteps(thrownAt, note.help) : []),
    ]),
    count,
    AHEAD,
  );
}

function strip(sheet: CallSheet, count: number, ahead: number): DelveCallStrip {
  const from = Math.max(0, count - 1);
  // His plain attacks are said to the end of their bar: what he does next is not known.
  const until = ahead > 0 ? count + ahead : 3;
  return {
    calls: Array.from({ length: until - from + 1 }, (_, index) => sheet(from + index)),
    now: count - from,
  };
}
