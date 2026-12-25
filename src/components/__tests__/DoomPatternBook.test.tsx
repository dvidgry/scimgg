// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DoomPatternBook } from '../DoomPatternBook';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const onPractice = vi.fn();
const onBeat = vi.fn();
const open = (tab: string) => {
  render(
    <DoomPatternBook
      isOpen
      onClose={() => {}}
      onPractice={onPractice}
      isBeatOn
      onBeatToggle={() => {}}
      onBeat={onBeat}
    />,
  );
  fireEvent.click(screen.getByRole('tab', { name: tab }));
};
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const word = () => screen.getByTestId('pattern-word').textContent;
const cue = () => screen.getByTestId('pattern-count').textContent;
/** Under test no word is said, so the tick is read off the timeline. */
const tick = () => document.querySelector('.pattern-timeline [aria-current]')?.getAttribute('aria-label') ?? '';
const score = () => screen.getByTestId('pattern-score').textContent;
/** A tick at a time, as each one sets the timer of the next. */
const play = (ticks: number) => {
  for (let tick = 0; tick < ticks; tick++) act(() => vi.advanceTimersByTime(600));
};
/** Clicks a tile of the map, drawn 250 pixels a side: ten a tile, from (19, 49) at its top left. */
const clickTile = (x: number, y: number) => {
  const map = screen.getByRole('img', { name: /^The arena/ });
  map.getBoundingClientRect = () => ({ x: 0, y: 0, width: 250, height: 250 }) as DOMRect;
  fireEvent.click(map, { clientX: (x - 19) * 10 + 5, clientY: (49 - y) * 10 + 5 });
};

describe('DoomPatternBook', () => {
  it('plays a part a tick at a time, and steps through it', () => {
    open('Placing the rocks');
    expect(word()).toBe('B');
    press('Play');
    play(6);
    expect(word()).toBe('2');
    expect(screen.getByText('A rock shatters and switches your prayers off')).toBeTruthy();
    press('Pause');
    play(3);
    expect(word()).toBe('2');
    press('Back a tick');
    expect(word()).toBe('B1');
    expect(screen.getByText('Click B1, as the first rock shatters').getAttribute('aria-current')).toBe('step');
  });

  it('warns of two clicks on one tick, and sounds each word as it plays', () => {
    onBeat.mockClear();
    open('Placing the rocks');
    press('Play');
    play(5);
    expect(screen.getByText('Two clicks in 5: range + hit')).toBeTruthy();
    play(5);
    expect(word()).toBe('range + hit');
    expect(screen.getByText('Two clicks now: range + hit')).toBeTruthy();
    const [click, tick] = ['click', 'tick'];
    expect(onBeat.mock.calls.flat()).toEqual([
      click,
      tick,
      tick,
      tick,
      tick,
      click,
      tick,
      tick,
      click,
      click,
      'double',
    ]);
  });

  it('counts a burrow afresh from each slam', () => {
    open('Burrow');
    press('Play');
    play(19);
    expect(cue()).toBe('He slams');
    expect(word()).toBe('D2');
    expect(screen.getByText('Click D2, and stand there')).toBeTruthy();
  });

  it('stops at each click under test until it is answered, and tells a wrong answer', () => {
    open('Placing the rocks');
    press('Test me');
    expect(screen.queryByText('Click B')).toBeNull();
    play(4);
    expect(tick()).toMatch(/^Tick 0\b/);
    clickTile(22, 47);
    expect(score()).toBe('1 of 1 right, 8 to go');
    play(9);
    expect(tick()).toMatch(/^Tick 5\b/);
    clickTile(22, 47);
    expect(screen.getByText('Not that one. The map shows where.')).toBeTruthy();
    play(2);
    expect(tick()).toMatch(/^Tick 5\b/);
    press('Go on');
    play(3);
    clickTile(27, 45);
    play(1);
    press('Protect from Missiles');
    expect(screen.getByText('Not that one. It is Protect from Magic.')).toBeTruthy();
    expect(score()).toBe('2 of 4 right, 5 to go');
  });

  it('gives nothing away in the timeline of what is still to be answered', () => {
    open('Later rock throws');
    const prayers = () => document.querySelectorAll('.pattern-timeline img').length;
    expect(prayers()).toBeGreaterThan(3);
    press('Test me');
    expect(prayers()).toBe(0);
    expect(document.querySelectorAll('.pattern-map__label')).toHaveLength(0);
    expect(screen.queryByTestId('pattern-word')).toBeNull();
  });

  it('hands a part over to be repeated in the fight', () => {
    open('Trees and waves');
    press('Practice in the fight');
    expect(onPractice).toHaveBeenCalledWith('trees');
  });
});
