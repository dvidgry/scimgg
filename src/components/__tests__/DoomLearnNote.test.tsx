// @vitest-environment happy-dom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { DelveLearn, DelveLearnNote, DelveLearnView } from '../../encounters/doom/delveLearn';
import type { SimulationState } from '../../types/simulation';
import { DoomLearnNote } from '../DoomLearnNote';

afterEach(cleanup);

const NOTE: DelveLearnNote = {
  pattern: 'boulders',
  cue: 'He throws a rock',
  count: 3,
  beats: [
    { at: 0, click: 'Click B' },
    { at: 5, click: 'Click B1' },
  ],
  help: 'show',
  miss: null,
};

function show(view: Partial<DelveLearnView>) {
  const learn = { view: () => ({ note: null, result: null, summary: null, ...view }) } as unknown as DelveLearn;
  const { container } = render(
    <DoomLearnNote learn={learn} state={{} as SimulationState} scene={{ x: 0, y: 0, width: 1000, height: 800 }} />,
  );
  return {
    text: container.textContent,
    next: container.querySelector('[aria-current="step"]')?.textContent,
  };
}

describe('DoomLearnNote', () => {
  it('says what he did, counts from it and marks the click to come', () => {
    expect(show({ note: NOTE })).toEqual({ text: 'He throws a rock: 30Click B5Click B1', next: '5Click B1' });
  });

  it('keeps the clicks to itself when only prompting, and everything on recall', () => {
    expect(show({ note: { ...NOTE, help: 'prompt' } })).toEqual({ text: 'He throws a rock: 305', next: '5' });
    expect(show({ note: { ...NOTE, help: 'recall' } }).text).toBe('');
  });

  it('says what was missed, and what help comes next time', () => {
    expect(show({ note: { ...NOTE, miss: '2 tiles from B on 5' } }).text).toContain('2 tiles from B on 5');
    const result = { pattern: 'runs', help: 'show', miss: null, next: { help: 'prompt', streak: 0 } } as const;
    expect(show({ result }).text).toBe('Burrow: rightNext time: only the count');
  });
});
