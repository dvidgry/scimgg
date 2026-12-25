import type React from 'react';
import { type DelveDrill, DRILL_NAMES } from '../encounters/doom/delveDrill';
import {
  type DelveLearn,
  type DelveLearnNote,
  type DelvePrayerNote,
  type DelveResult,
  PATTERN_NAMES,
} from '../encounters/doom/delveLearn';
import type { DelveHelp } from '../encounters/doom/delveLearnProgress';
import type { Rect } from '../layout/osrsClientLayout';
import type { SimulationState } from '../types/simulation';
import { GuideNote } from './GuideNote';
import { ProtectIcon } from './ProtectIcon';

interface DoomLearnNoteProps {
  readonly learn: DelveLearn;
  readonly state: SimulationState;
  readonly scene: Rect;
  readonly drill: DelveDrill | null;
}

const NEXT_HELP: Readonly<Record<DelveHelp, string>> = {
  show: 'Next time: the tiles and the count',
  prompt: 'Next time: only the count',
  recall: 'Next time: no help',
};

/**
 * Learn mode's words: what to see, the count from it and the clicks on it, less whatever the player is to know by
 * now; and how it went. The fight's end screen sums it up (`OutcomeLessons`).
 */
export const DoomLearnNote: React.FC<DoomLearnNoteProps> = ({ learn, state, scene, drill }) => {
  const { note, prayers, results } = learn.view(state);
  const shownNote = note?.help === 'recall' ? null : note;
  const shownPrayers = prayers?.help === 'recall' ? null : prayers;
  // What went wrong with a pattern still under way is said with it.
  const shownResults = note?.miss || prayers?.miss ? [] : results;
  if (!drill && !shownNote && !shownPrayers && shownResults.length === 0) return null;
  return (
    <GuideNote scene={scene} testId="doom-learn-note">
      {drill && (
        <span className="guide-note__muted">
          {DRILL_NAMES[drill.id]}: round {drill.round}
        </span>
      )}
      {shownNote && <Pattern note={shownNote} />}
      {shownPrayers && <Prayers note={shownPrayers} />}
      {shownResults.map((result) => (
        <Result key={result.pattern} result={result} />
      ))}
    </GuideNote>
  );
};

const Pattern: React.FC<{ readonly note: DelveLearnNote }> = ({ note: { cue, count, beats, help, miss } }) => {
  const next = beats.findIndex(({ at }) => at >= count);
  return (
    <>
      <span className="guide-note__now">
        {cue}: {count}
      </span>
      {help === 'show' ? (
        beats.map(({ at, click }, index) => (
          <span key={at} className="guide-note__beat" aria-current={index === next ? 'step' : undefined}>
            <span className="guide-note__count">{at}</span>
            <span>{click}</span>
          </span>
        ))
      ) : (
        <div className="guide-note__cycle">
          {beats.map(({ at }, index) => (
            <span key={at} className="guide-note__step" aria-current={index === next ? 'step' : undefined}>
              {at}
            </span>
          ))}
        </div>
      )}
      {miss && <span className="guide-note__alert">{miss}</span>}
    </>
  );
};

/** The six prayers of a throw, over the counts they are clicked on; only the counts once they are to be known. */
const Prayers: React.FC<{ readonly note: DelvePrayerNote }> = ({ note: { count, beats, help, miss } }) => (
  <>
    <div className="guide-note__cycle">
      {beats.map(({ at, style }) => (
        <span
          key={at}
          className="guide-note__step"
          aria-current={at === Math.max(count, beats[0].at) ? 'step' : undefined}
        >
          {help === 'show' && <ProtectIcon style={style} />}
          {at}
        </span>
      ))}
    </div>
    {miss && <span className="guide-note__alert">{miss}</span>}
  </>
);

const Result: React.FC<{ readonly result: DelveResult }> = ({ result }) => (
  <>
    <span className={result.miss ? 'guide-note__alert' : 'guide-note__seen'}>
      {PATTERN_NAMES[result.pattern]}: {result.miss ?? 'right'}
    </span>
    <span className="guide-note__muted">{NEXT_HELP[result.next.help]}</span>
  </>
);
