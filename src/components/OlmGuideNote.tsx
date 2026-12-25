import type React from 'react';
import { shownOlmGuide } from '../encounters/greatOlm/olmGuide';
import type { Rect } from '../layout/osrsClientLayout';
import type { SimulationState } from '../types/simulation';
import { GuideNote } from './GuideNote';

interface OlmGuideNoteProps {
  readonly state: SimulationState;
  /** The part of the scene the sidebars leave visible, in frame pixels. */
  readonly scene: Rect;
}

const CYCLE = ['A', 'N', 'A', 'S'] as const;

const inTicks = (ticks: number) => `in ${ticks} ${ticks === 1 ? 'tick' : 'ticks'}`;

/**
 * The Olm Guide's words, at the scene's left to leave his head in view: where he is in his cycle and how the player can tell, what to do
 * about his next step and why, and once out of the loop when they are back. The clicks are in the scene.
 */
export const OlmGuideNote: React.FC<OlmGuideNoteProps> = ({ state, scene }) => {
  const plan = shownOlmGuide(state);
  if (!plan || (!plan.cycle && !plan.fix)) return null;
  const { cycle, fix } = plan;
  return (
    <GuideNote scene={scene} testId="olm-guide-note">
      {cycle && (
        <>
          <span className="guide-note__muted">
            {cycle.phase}, {cycle.facing}
          </span>
          <div className="guide-note__cycle">
            {CYCLE.map((letter, step) => (
              <span
                // biome-ignore lint/suspicious/noArrayIndexKey: his four steps never change places.
                key={step}
                className="guide-note__step"
                aria-current={step === cycle.step ? 'step' : undefined}
              >
                {letter}
              </span>
            ))}
            <span className="guide-note__due">
              {cycle.due} {inTicks(cycle.ticks)}
            </span>
          </div>
          <span className="guide-note__seen">{cycle.tell}</span>
        </>
      )}
      {fix?.seen.map((line) => (
        <span key={line} className="guide-note__alert">
          {line}
        </span>
      ))}
      {cycle && (
        <>
          <span className="guide-note__now">{cycle.action}</span>
          <span className="guide-note__muted">{cycle.why}</span>
        </>
      )}
      {fix?.now && <span className="guide-note__now">{fix.now}</span>}
      {fix && fix.back > 0 && <span className="guide-note__muted">Back in the loop {inTicks(fix.back)}</span>}
    </GuideNote>
  );
};
