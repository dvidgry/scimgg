import type React from 'react';
import { type DelveDrill, DRILL_NAMES } from '../encounters/doom/delveDrill';
import { type DelveLearn, type DelveResult, PATTERN_NAMES } from '../encounters/doom/delveLearn';
import type { DelveHelp } from '../encounters/doom/delveLearnProgress';
import type { Rect } from '../layout/osrsClientLayout';
import type { SimulationState } from '../types/simulation';
import { DoomCall } from './DoomCall';
import { GuideNote } from './GuideNote';

interface DoomLearnNoteProps {
  readonly learn: DelveLearn;
  readonly state: SimulationState;
  readonly scene: Rect;
  readonly drill: DelveDrill | null;
}

const NEXT_HELP: Readonly<Record<DelveHelp, string>> = {
  show: 'Next time: the tiles and the words',
  prompt: 'Next time: only the beat',
  recall: 'Next time: no help',
};

/**
 * Learn mode's words: what to see and the call from it, a word a tick, less whatever the player is to know by now;
 * and how it went. The fight's end screen sums it up (`OutcomeLessons`).
 */
export const DoomLearnNote: React.FC<DoomLearnNoteProps> = ({ learn, state, scene, drill }) => {
  const { note, prayers, call, results } = learn.view(state);
  // What went wrong with a pattern still under way is said with it.
  const misses = [note?.miss, prayers?.miss].filter((miss) => miss != null);
  const shownResults = misses.length > 0 ? [] : results;
  if (!drill && !call && shownResults.length === 0) return null;
  return (
    <GuideNote scene={scene} testId="doom-learn-note">
      {drill && (
        <span className="guide-note__muted">
          {DRILL_NAMES[drill.id]}: round {drill.round}
        </span>
      )}
      {call && (
        <>
          {note && note.help !== 'recall' && <span className="guide-note__now">{note.rhythm.cue}</span>}
          <DoomCall strip={call} />
        </>
      )}
      {misses.map((miss) => (
        <span key={miss} className="guide-note__alert">
          {miss}
        </span>
      ))}
      {shownResults.map((result) => (
        <Result key={result.pattern} result={result} />
      ))}
    </GuideNote>
  );
};

const Result: React.FC<{ readonly result: DelveResult }> = ({ result }) => (
  <>
    <span className={result.miss ? 'guide-note__alert' : 'guide-note__seen'}>
      {PATTERN_NAMES[result.pattern]}: {result.miss ?? 'right'}
    </span>
    <span className="guide-note__muted">{NEXT_HELP[result.next.help]}</span>
  </>
);
