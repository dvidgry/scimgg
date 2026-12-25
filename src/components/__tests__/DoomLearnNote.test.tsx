// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { DelveDrill } from '../../encounters/doom/delveDrill';
import {
  type DelveLearn,
  type DelveLearnNote,
  type DelveLearnView,
  rockPrayers,
} from '../../encounters/doom/delveLearn';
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

function show(view: Partial<DelveLearnView>, drill: DelveDrill | null = null) {
  const learn = {
    view: () => ({ note: null, prayers: null, results: [], summary: null, ...view }),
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
  it('says what he did, counts from it and marks the click to come', () => {
    expect(show({ note: NOTE })).toEqual({ text: 'He throws a rock: 30Click B5Click B1', next: '5Click B1' });
  });

  it('keeps the clicks to itself when only prompting, and everything on recall', () => {
    expect(show({ note: { ...NOTE, help: 'prompt' } })).toEqual({ text: 'He throws a rock: 305', next: '5' });
    expect(show({ note: { ...NOTE, help: 'recall' } }).text).toBe('');
  });

  it("shows a throw's prayers over their counts, then the counts alone, then nothing", () => {
    const prayers = { count: 3, beats: rockPrayers('magic'), help: 'show', miss: null } as const;
    const icons = () =>
      screen.queryAllByRole('img').map((icon) => icon.getAttribute('alt')?.replace('Protect from ', ''));
    expect(show({ prayers })).toEqual({ text: '91011121314', next: '9' });
    expect(icons()).toEqual(['Magic', 'Missiles', 'Magic', 'Magic', 'Missiles', 'Magic']);
    cleanup();
    expect(show({ prayers: { ...prayers, count: 12, help: 'prompt' } })).toEqual({ text: '91011121314', next: '12' });
    expect(icons()).toEqual([]);
    expect(show({ prayers: { ...prayers, help: 'recall' } }).text).toBe('');
  });

  it('names the part being repeated between its patterns', () => {
    expect(show({}, new DelveDrill('runs')).text).toBe('Burrow: round 1');
  });

  it('says what was missed, and what help comes next time', () => {
    expect(show({ note: { ...NOTE, miss: '2 tiles from B on 5' } }).text).toContain('2 tiles from B on 5');
    const result = { pattern: 'runs', help: 'show', miss: null, next: { help: 'prompt', streak: 0 } } as const;
    expect(show({ results: [result] }).text).toBe('Burrow: rightNext time: only the count');
  });
});
