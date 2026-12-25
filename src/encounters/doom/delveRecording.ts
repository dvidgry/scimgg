import type { Coordinate } from '../../types/simulation';
import type { DoomAttackStyle } from './snapshot';

/** One tick of a recorded part of the fight, as it shows, with the clicks made in it. */
export interface DelveFrame {
  readonly count: number;
  /** His south-west tile. */
  readonly boss: Coordinate;
  readonly form: 'normal' | 'shield' | 'burrow';
  readonly you: Coordinate;
  readonly rocks: readonly Coordinate[];
  /** Tiles something is about to land on. */
  readonly falling: readonly Coordinate[];
  readonly eye: Coordinate | null;
  readonly trees: readonly Coordinate[];
  /** The earthen shield's middle tile. */
  readonly cover: Coordinate | null;
  readonly larvae: readonly { readonly tile: Coordinate; readonly style: DoomAttackStyle }[];
  /** What happened as this tick came. */
  readonly events: readonly string[];
  readonly click: { readonly label: string; readonly tile: Coordinate } | null;
  /** The protection prayer clicked, and the one up. */
  readonly prayed: DoomAttackStyle | null;
  readonly praying: DoomAttackStyle | null;
}

/** A frame as stored: only what differs from the one before, the first of all from `BLANK`. */
export type StoredFrame = Partial<DelveFrame>;

const BLANK: DelveFrame = {
  count: 0,
  boss: [0, 0],
  form: 'normal',
  you: [0, 0],
  rocks: [],
  falling: [],
  eye: null,
  trees: [],
  cover: null,
  larvae: [],
  events: [],
  click: null,
  prayed: null,
  praying: null,
};
const KEYS = Object.keys(BLANK) as (keyof DelveFrame)[];

export function storeFrames(frames: readonly DelveFrame[]): readonly StoredFrame[] {
  return frames.map((frame, index) => {
    const before = frames[index - 1] ?? BLANK;
    return Object.fromEntries(
      KEYS.filter((key) => JSON.stringify(frame[key]) !== JSON.stringify(before[key])).map((key) => [key, frame[key]]),
    );
  });
}

export function readFrames(stored: readonly StoredFrame[]): readonly DelveFrame[] {
  let last = BLANK;
  return stored.map((change) => {
    last = { ...last, ...change };
    return last;
  });
}
