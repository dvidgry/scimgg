// @vitest-environment happy-dom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { DelveCallStrip } from '../../encounters/doom/delveCall';
import { DelveDrill } from '../../encounters/doom/delveDrill';
import { BOULDERS, type DelveLearn, type DelveLearnNote, type DelveLearnView } from '../../encounters/doom/delveLearn';
import type { SimulationState } from '../../types/simulation';
import { DoomLearnNote } from '../DoomLearnNote';

afterEach(cleanup);

const NOTE: DelveLearnNote = {
  pattern: 'boulders',
  rhythm: BOULDERS,
  isCharged: true,
  count: 9,
  help: 'show',
  miss: null,
};
const CALL: DelveCallStrip = {
  calls: [
    { words: ['dodge'], kind: 'click' },
    { words: ['mage'], kind: 'click' },
    { words: ['range', 'hit'], kind: 'double' },
    { words: ['mage'], kind: 'click' },
  ],
  now: 1,
};

function show(view: Partial<DelveLearnView>, drill: DelveDrill | null = null) {
  const learn = {
    view: () => ({ note: null, prayers: null, call: null, results: [], summary: null, ...view }),
  } as unknown as DelveLearn;
  const { container } = render(
    <DoomLearnNote
      learn={learn}
      state={{} as SimulationState}
      scene={{ x: 0, y: 0, width: 1000, height: 800 }}
      drill={drill}
    />,
  );
  return {
    text: container.textContent,
    next: container.querySelector('[aria-current="step"]')?.textContent,
  };
}

describe('DoomLearnNote', () => {
  it('says what he did, the call from it, and that two clicks are coming', () => {
    expect(show({ note: NOTE, call: CALL })).toEqual({
      text: 'He throws a rockdodgemagerange + hitmageTwo clicks in 1: range + hit',
      next: 'mage',
    });
    cleanup();
    expect(show({ note: NOTE, call: { ...CALL, now: 2 } }).text).toContain('Two clicks now: range + hit');
    cleanup();
    expect(show({ note: NOTE, call: { ...CALL, now: 3 } }).text).not.toContain('Two clicks');
  });

  it('says nothing of a part the player is to know', () => {
    expect(show({ note: { ...NOTE, help: 'recall' } }).text).toBe('');
  });

  it('names the part being repeated between its patterns', () => {
    expect(show({}, new DelveDrill('runs')).text).toBe('Burrow: round 1');
  });

  it('says what was missed, and what help comes next time', () => {
    expect(show({ note: { ...NOTE, miss: '2 tiles from B' }, call: CALL }).text).toContain('2 tiles from B');
    const result = { pattern: 'runs', help: 'show', miss: null, next: { help: 'prompt', streak: 0 } } as const;
    expect(show({ results: [result] }).text).toBe('Burrow: rightNext time: only the beat');
  });
});
