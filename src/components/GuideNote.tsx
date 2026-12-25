import type React from 'react';
import type { Rect } from '../layout/osrsClientLayout';
import './GuideNote.css';

interface GuideNoteProps {
  /** The part of the scene the sidebars leave visible, in frame pixels. */
  readonly scene: Rect;
  readonly testId: string;
  readonly children: React.ReactNode;
}

const NOTE_WIDTH = 264;
const NOTE_LEFT = 5;
/** Under the menu row, or in a scene too narrow for the boss health bar beside the note, under that too. */
const NOTE_TOP = 46;
const NOTE_TOP_UNDER_BAR = 96;
const BAR_BESIDE_WIDTH = 900;

/** A boss guide's words, at the scene's left to leave the fight in view. */
export const GuideNote: React.FC<GuideNoteProps> = ({ scene, testId, children }) => (
  <div
    className="guide-note"
    data-testid={testId}
    style={{
      left: scene.x + NOTE_LEFT,
      top: scene.y + (scene.width >= BAR_BESIDE_WIDTH ? NOTE_TOP : NOTE_TOP_UNDER_BAR),
      width: NOTE_WIDTH,
    }}
  >
    {children}
  </div>
);
