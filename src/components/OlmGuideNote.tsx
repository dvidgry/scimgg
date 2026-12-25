import type React from 'react';
import { shownOlmGuide } from '../encounters/greatOlm/olmGuide';
import type { Rect } from '../layout/osrsClientLayout';
import type { SimulationState } from '../types/simulation';
import './OlmGuideNote.css';

interface OlmGuideNoteProps {
  readonly state: SimulationState;
  /** The part of the scene the sidebars leave visible, in frame pixels. */
  readonly scene: Rect;
}

const NOTE_WIDTH = 264;
const NOTE_LEFT = 5;
/** Under the menu row, or in a scene too narrow for the boss health bar beside the note, under that too. */
const NOTE_TOP = 46;
const NOTE_TOP_UNDER_BAR = 96;
const BAR_BESIDE_WIDTH = 900;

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
    <div
      className="olm-guide-note"
      data-testid="olm-guide-note"
      style={{
        left: scene.x + NOTE_LEFT,
        top: scene.y + (scene.width >= BAR_BESIDE_WIDTH ? NOTE_TOP : NOTE_TOP_UNDER_BAR),
        width: NOTE_WIDTH,
      }}
    >
      {cycle && (
        <>
          <span className="olm-guide-note__muted">
            {cycle.phase}, {cycle.facing}
          </span>
          <div className="olm-guide-note__cycle">
            {CYCLE.map((letter, step) => (
              <span
                // biome-ignore lint/suspicious/noArrayIndexKey: his four steps never change places.
                key={step}
                className="olm-guide-note__step"
                aria-current={step === cycle.step ? 'step' : undefined}
              >
                {letter}
              </span>
            ))}
            <span className="olm-guide-note__due">
              {cycle.due} {inTicks(cycle.ticks)}
            </span>
          </div>
          <span className="olm-guide-note__seen">{cycle.tell}</span>
        </>
      )}
      {fix?.seen.map((line) => (
        <span key={line} className="olm-guide-note__alert">
          {line}
        </span>
      ))}
      {cycle && (
        <>
          <span className="olm-guide-note__now">{cycle.action}</span>
          <span className="olm-guide-note__muted">{cycle.why}</span>
        </>
      )}
      {fix?.now && <span className="olm-guide-note__now">{fix.now}</span>}
      {fix && fix.back > 0 && <span className="olm-guide-note__muted">Back in the loop {inTicks(fix.back)}</span>}
    </div>
  );
};
