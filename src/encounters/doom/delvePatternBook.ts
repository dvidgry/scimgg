import type { Coordinate } from '../../types/simulation';
import { DOOM_SIZE } from './constants';
import { callSheet, clickSteps, type DelveCall, dodgeSteps, prayerSteps } from './delveCall';
import {
  ATTACKS,
  BOULDERS,
  type DelveBeat,
  PATTERN_NAMES,
  PUNISH,
  type Rhythm,
  type RockStyle,
  rockPrayers,
  runRhythm,
  TREES,
} from './delveLearn';
import { DELVE_B, DELVE_B1, DELVE_D1, DELVE_D2, DELVE_D3, isUnderDoom, sameTile, tileDistance } from './delvePlanner';
import { type DelveFrame, readFrames, type StoredFrame } from './delveRecording';
import recordings from './delveRecordings.json';

/**
 * The pattern book: each part of delve 8 tick by tick, as auto mode played it, with what to see, where to stand,
 * how long to wait and what to pray. `delveRecordings.json` holds the fights, and `delvePatternBook.test.ts` plays
 * them again and fails if they come out otherwise. The method is docs/encounters/doom-delve-8-method.md.
 */
export const DELVE_LESSONS = ['attacks', 'boulders', 'punish', 'shield', 'runs', 'trees'] as const;
export type DelveLessonId = (typeof DELVE_LESSONS)[number];

/** The fight and the ticks each part was recorded from. */
export const RECORDED_FROM: Readonly<Record<DelveLessonId, { seed: number; from: number; until: number }>> = {
  attacks: { seed: 34, from: 10, until: 23 },
  boulders: { seed: 9, from: 10, until: 26 },
  punish: { seed: 5, from: 47, until: 63 },
  shield: { seed: 1, from: 71, until: 112 },
  runs: { seed: 8, from: 110, until: 159 },
  trees: { seed: 11, from: 145, until: 175 },
};

const SHIELD: Rhythm = {
  cue: 'His shield is up',
  beats: [],
};

interface LessonText {
  readonly name: string;
  readonly see: string;
  readonly stand: string;
  readonly wait: string;
  readonly pray: string;
  /** A count starts wherever the recorded one goes back to 0: one rhythm for each. */
  readonly rhythms: readonly Rhythm[];
}

const ROCK_PRAYERS =
  'Both shatters switch prayers off. From the second: his, other, his, wait, other, his. His is the style he threw. On wait the right one is up already: a click would switch it off.';

const TEXT: Readonly<Record<DelveLessonId, LessonText>> = {
  attacks: {
    name: 'His attacks',
    see: 'He attacks every 4 ticks. Each orb lands 5 ticks after he attacks.',
    stand: '2 to 7 tiles from him. Right beside him, his tongue hits through prayer.',
    wait: 'Attack, 2, 3, pray. The orb shows just before 3: read it, then click.',
    pray: 'Match each orb: melee, magic or ranged, in no set order. If its prayer is up already, leave it.',
    rhythms: [ATTACKS],
  },
  boulders: {
    name: PATTERN_NAMES.boulders,
    see: 'One throw brings two rocks. The first shatters after 6 ticks and the second after 9.',
    stand: 'A rock lands and stays where you stand as each one shatters. Put them on B and B1: his burrow needs both.',
    wait: 'B, 2, 3, 4, 5, B1, 2, 3, dodge, then straight into the prayers. You reach B by 5, and B1 by dodge.',
    pray: ROCK_PRAYERS,
    rhythms: [BOULDERS],
  },
  punish: {
    name: PATTERN_NAMES.punish,
    see: 'The same throw, with your rocks already up. In about 3 throws of 5 he also charges a beam: a bar over him.',
    stand:
      'Two tiles from him, where a halberd reaches. Leave your tile as each rock shatters. The second dodge is on the first prayer: two clicks.',
    wait: 'If he charges: throw, 2, 3, hit. Not sooner, or his next throw could switch your prayers off under the last orb.',
    pray: ROCK_PRAYERS,
    rhythms: [PUNISH],
  },
  shield: {
    name: 'Demonic shield',
    see: 'It comes at 75% health, and again after the waves. A bar fills for 17 ticks, then he fires a beam.',
    stand:
      'Close to him, between him and the larvae. One that dies within 3 tiles of his middle takes 100 off the shield.',
    wait: 'No set call, as larvae drop at random. Any demonbane hit on him starts the 17 ticks again: hit him before 17, larvae in between.',
    pray: 'He throws nothing while it is up. Save your prayer points.',
    rhythms: [SHIELD],
  },
  runs: {
    name: PATTERN_NAMES.runs,
    see: 'He runs three times, at where you stood: 4 tiles past you, or to the wall. He slams 7 ticks after he stops.',
    stand: 'D1, D2 and D3 draw him where a rock covers you, or onto a rock, which stops his slam.',
    wait: 'D1, 2 to 7, hide. After each slam: D2 or D3, 2, 3, hide. Sooner, and he aims his run at where you hide.',
    pray: 'He throws an orb every second tick as he runs, in any style. Each lands 3 ticks later: read it and pray.',
    rhythms: [runRhythm(true, 'D1'), runRhythm(false, 'D2'), runRhythm(false, 'D3')],
  },
  trees: {
    name: PATTERN_NAMES.trees,
    see: 'Trees come 6 ticks after he is up. The first of five waves lands 2 ticks after your shield click, then one every 2.',
    stand: 'Under the shield. It rises at your second tree and walks to your first, a tile a tick: walk with it.',
    wait: 'The second tree is 15 ticks after the first, and the shield 4 after that. Here the tree falls on the wait. Any sooner, and the shield is gone before the last wave.',
    pray: 'He may throw a rock first: dodge both shatters, into the same prayers. None come with the waves.',
    rhythms: [TREES],
  },
};

export interface DelveMark {
  readonly label: string;
  readonly tiles: readonly Coordinate[];
}
/** The Deep Delve pack's tiles that the clicks name. */
export const DELVE_MARKS: readonly DelveMark[] = [
  { label: 'B', tiles: [DELVE_B] },
  { label: 'B1', tiles: [DELVE_B1] },
  { label: 'D1', tiles: DELVE_D1 },
  { label: 'D2', tiles: DELVE_D2 },
  { label: 'D3', tiles: DELVE_D3 },
];

/** A click the player is asked for: a tile, or a prayer. */
export interface DelveAsk {
  /** The frame it is due in. */
  readonly index: number;
  readonly prompt: string;
  readonly answer:
    | { readonly kind: 'tile'; readonly isRight: (tile: Readonly<Coordinate>) => boolean }
    | { readonly kind: 'prayer'; readonly style: RockStyle };
}

export interface DelvePage extends LessonText {
  readonly id: DelveLessonId;
  readonly frames: readonly DelveFrame[];
  /** The rhythm each frame is counted in. */
  readonly rhythmOf: (index: number) => Rhythm;
  /** What is said on each frame. */
  readonly calls: readonly DelveCall[];
  readonly asks: readonly DelveAsk[];
}

type TileAnswer = (frame: DelveFrame, inTwo: DelveFrame) => (tile: Readonly<Coordinate>) => boolean;
const onOneOf =
  (tiles: readonly Coordinate[]): TileAnswer =>
  () =>
  (tile) =>
    tiles.some((one) => sameTile(one, tile));
const onHim: TileAnswer = (frame) => (tile) => isUnderDoom(tile, frame.boss);
/** Off the player's own tile, and every other that something is about to land on. */
const clear: TileAnswer = (frame) => (tile) =>
  !sameTile(tile, frame.you) && !frame.falling.some((one) => sameTile(one, tile)) && !isUnderDoom(tile, frame.boss);
/** Nearer than this and the shield arrives before the waves are over. */
const TREES_APART = 8;
const farTree: TileAnswer = (frame) => (tile) =>
  frame.trees.some((tree) => sameTile(tree, tile)) && tileDistance(tile, frame.you) >= TREES_APART;
const nearTree: TileAnswer = (frame) => (tile) =>
  frame.trees.some((tree) => sameTile(tree, tile)) && tileDistance(tile, frame.you) <= 2;
/** Under the shield as the first wave lands, two ticks on. */
const underCover: TileAnswer = (_frame, wave) => (tile) => wave.cover !== null && tileDistance(tile, wave.cover) <= 1;

type TileAsk = readonly [rhythm: number, count: number, prompt: string, answer: TileAnswer];
const TILE_ASKS: Readonly<Record<DelveLessonId, readonly TileAsk[]>> = {
  attacks: [],
  shield: [],
  boulders: [
    [0, 0, 'He throws a rock. Where do you go?', onOneOf([DELVE_B])],
    [0, 5, 'The first rock is about to shatter. Where to now?', onOneOf([DELVE_B1])],
    [0, 8, 'The second is about to shatter. Where to now?', clear],
    [0, 10, 'He is charging his beam. What do you click?', onHim],
  ],
  punish: [
    [0, 3, 'He is charging his beam. What do you click?', onHim],
    [0, 6, 'The first rock shatters. Where do you go?', clear],
    [0, 9, 'The second rock shatters. Where do you go?', clear],
  ],
  runs: [
    [0, 0, 'He burrows. Where do you draw his first run from?', onOneOf(DELVE_D1)],
    [1, 0, 'He slams. Where do you draw his second run from?', onOneOf(DELVE_D2)],
    [2, 0, 'He slams again. Where do you draw his last run from?', onOneOf(DELVE_D3)],
  ],
  trees: [
    [0, 0, 'The trees are up. Which do you hit first?', farTree],
    [0, 15, 'Time for your second tree. Which one?', nearTree],
    [0, 19, 'The shield rises. Where do you go?', underCover],
  ],
};

/** The throw recorded in a part, and its tick. */
const THROWN: Partial<Record<DelveLessonId, { readonly at: number; readonly style: RockStyle }>> = {
  boulders: { at: 0, style: 'magic' },
  punish: { at: 0, style: 'magic' },
  trees: { at: 3, style: 'magic' },
};

/** The shield's calls are its recording's own, by the guide's name for each click: no two are alike. */
const SHIELD_WORD: Readonly<Record<string, string>> = {
  'Break shield': 'hit',
  Melee: 'larva',
  Magic: 'larva',
  Range: 'larva',
  Step: 'dodge',
};
const recordedSteps = (frames: readonly DelveFrame[]): readonly DelveBeat[] =>
  frames.flatMap(({ click }, at) =>
    click && SHIELD_WORD[click.label] ? [{ at, word: SHIELD_WORD[click.label], click: click.label }] : [],
  );

function pageOf(id: DelveLessonId): DelvePage {
  const text = TEXT[id];
  // The import's type is too wide for the tiles in it.
  const frames = readFrames(recordings[id] as unknown as readonly StoredFrame[]);
  const starts = frames.flatMap(({ count }, index) => (index === 0 || count < frames[index - 1].count ? [index] : []));
  const rhythmAt = (index: number) => Math.max(0, starts.filter((start) => start <= index).length - 1);
  const asks: DelveAsk[] = TILE_ASKS[id].map(([rhythm, count, prompt, answer]) => {
    const index = starts[rhythm] + count;
    return {
      index,
      prompt,
      answer: { kind: 'tile', isRight: answer(frames[index], frames[index + 2]) },
    };
  });
  const thrown = THROWN[id];
  for (const { at, style, isHeld } of thrown?.at === 0 ? rockPrayers(thrown.style) : []) {
    if (isHeld) continue;
    asks.push({ index: at, prompt: 'He threw a magic rock. Which prayer now?', answer: { kind: 'prayer', style } });
  }
  const rhythmOf = (index: number) => text.rhythms[Math.min(rhythmAt(index), text.rhythms.length - 1)];
  const calls = frames.map(({ count }, index) => {
    const rhythm = id === 'shield' ? { ...SHIELD, beats: recordedSteps(frames) } : rhythmOf(index);
    return callSheet([
      ...(thrown ? prayerSteps(rockPrayers(thrown.style), thrown.at, 'show') : []),
      ...clickSteps(rhythm, true, 'show'),
      ...(id === 'trees' && thrown ? dodgeSteps(thrown.at, 'show') : []),
    ])(count);
  });
  return {
    ...text,
    id,
    frames,
    rhythmOf,
    calls,
    asks: asks.sort((a, b) => a.index - b.index),
  };
}

export const DELVE_PAGES: readonly DelvePage[] = DELVE_LESSONS.map(pageOf);

/** The middle of his 5 by 5, from its south-west tile. */
export const middleOf = ([x, y]: Readonly<Coordinate>): Coordinate => [
  x + (DOOM_SIZE - 1) / 2,
  y + (DOOM_SIZE - 1) / 2,
];
