import type React from 'react';
import { shownOlmGuide } from '../encounters/greatOlm/scytheGuide';
import type { Rect } from '../layout/osrsClientLayout';
import type { SimulationState } from '../types/simulation';
import './OlmGuideNote.css';

interface OlmGuideNoteProps {
  readonly state: SimulationState;
  /** The part of the scene the sidebars leave visible, which the note centers on, in frame pixels. */
  readonly scene: Rect;
  /** The chrome at the scene's right the note keeps clear of: the minimap with its orbs, and Plugins. */
  readonly chrome?: readonly Rect[];
}

/** The widest the note grows, and its gap from the chrome. */
const NOTE_WIDTH = 320;
const NOTE_GAP = 8;

/** Centered on the scene, or as near as the chrome beside it allows. */
function noteLeft(scene: Rect, chrome: readonly Rect[]): number {
  const centred = scene.x + scene.width / 2 - NOTE_WIDTH / 2;
  const edges = chrome.filter(({ x, width }) => width > 0 && x > scene.x + scene.width / 2).map(({ x }) => x);
  return Math.round(Math.max(scene.x, Math.min(centred, ...edges.map((x) => x - NOTE_GAP - NOTE_WIDTH))));
}

/**
 * The Olm Guide's words, under the boss bar while the player is out of his cycle or a special is out: what
 * they can see, what to do about his next step, and when they are back. The clicks are in the scene.
 */
export const OlmGuideNote: React.FC<OlmGuideNoteProps> = ({ state, scene, chrome = [] }) => {
  const fix = shownOlmGuide(state)?.fix;
  if (!fix) return null;
  return (
    <div className="olm-guide-note-anchor" style={{ left: noteLeft(scene, chrome), width: NOTE_WIDTH }}>
      <div className="olm-guide-note" data-testid="olm-guide-note">
        {fix.seen.map((line) => (
          <span key={line} className="olm-guide-note__seen">
            {line}
          </span>
        ))}
        <span className="olm-guide-note__now">{fix.now}</span>
        {fix.back > 0 && (
          <span className="olm-guide-note__back">
            Back in the loop in {fix.back} {fix.back === 1 ? 'tick' : 'ticks'}
          </span>
        )}
      </div>
    </div>
  );
};
