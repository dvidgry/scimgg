import type React from 'react';
import {
  type DelveLearn,
  type DelveLearnNote,
  type DelveLearnView,
  PATTERN_NAMES,
} from '../encounters/doom/delveLearn';
import type { DelveHelp } from '../encounters/doom/delveLearnProgress';
import type { Rect } from '../layout/osrsClientLayout';
import type { SimulationState } from '../types/simulation';
import { GuideNote } from './GuideNote';

interface DoomLearnNoteProps {
  readonly learn: DelveLearn;
  readonly state: SimulationState;
  readonly scene: Rect;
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
export const DoomLearnNote: React.FC<DoomLearnNoteProps> = ({ learn, state, scene }) => {
  const { note, result } = learn.view(state);
  const shownNote = note?.help === 'recall' ? null : note;
  if (!shownNote && !result) return null;
  return (
    <GuideNote scene={scene} testId="doom-learn-note">
      {shownNote && <Pattern note={shownNote} />}
      {result && !note?.miss && <Result result={result} />}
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

const Result: React.FC<{ readonly result: NonNullable<DelveLearnView['result']> }> = ({ result }) => (
  <>
    <span className={result.miss ? 'guide-note__alert' : 'guide-note__seen'}>
      {PATTERN_NAMES[result.pattern]}: {result.miss ?? 'right'}
    </span>
    <span className="guide-note__muted">{NEXT_HELP[result.next.help]}</span>
  </>
);
