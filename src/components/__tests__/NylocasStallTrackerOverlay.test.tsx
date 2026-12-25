// @vitest-environment happy-dom

import { cleanup, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { EncounterSnapshot } from '../../core/encounters/snapshot';
import type { NylocasPublicState } from '../../encounters/nylocas/snapshot';
import { NylocasStallTrackerOverlay } from '../NylocasStallTrackerOverlay';
import { TooltipProvider } from '../Tooltip';

const room: NylocasPublicState = {
  role: 'melee',
  wave: 20,
  alive: 17,
  cap: 24,
  nextCheckTick: 190,
  stalls: [],
  bossTick: null,
  calls: { hit: 0, missed: 0 },
  marks: [],
  now: null,
  next: null,
  cast: null,
  bots: [],
};

function show(state: Partial<NylocasPublicState>, enabled = true) {
  const encounter: EncounterSnapshot = { kind: 'nylocas', state: { ...room, ...state }, visuals: {} };
  render(<NylocasStallTrackerOverlay enabled={enabled} encounter={encounter} />, { wrapper: TooltipProvider });
}

const rows = () =>
  screen
    .getAllByRole('row')
    .slice(1)
    .map((row) => [...row.children].map((cell) => cell.textContent));
const count = () => document.querySelector('.nylocas-stalls__count');

describe('the Nylocas Stall Tracker', () => {
  it('counts the room against the cap for the next wave', () => {
    show({});
    expect(count()?.textContent).toBe('17/24');
    expect(count()?.className).not.toContain('--full');
  });

  it('turns the count red at the cap', () => {
    show({ wave: 12, alive: 12, cap: 12 });
    expect(count()?.className).toContain('--full');
  });

  it('holds nothing against the room once the last wave is in', () => {
    show({ wave: 31, alive: 25, nextCheckTick: null });
    expect(count()?.className).not.toContain('--full');
  });

  it('lists each stall by the last wave in, its count against the cap of the wave held up, and the total', () => {
    show({
      stalls: [
        { wave: 13, tick: 100, alive: 12 },
        { wave: 20, tick: 170, alive: 14 },
        { wave: 21, tick: 190, alive: 25 },
      ],
    });
    expect(rows()).toEqual([
      ['12', '12/12', '1'],
      ['19', '14/12', '2'],
      ['20', '25/24', '3'],
    ]);
  });

  it('keeps the latest stalls when there are more than fit', () => {
    show({ stalls: Array.from({ length: 9 }, (_, index) => ({ wave: 28, tick: 240 + index * 4, alive: 24 + index })) });
    expect(rows().map(([, , total]) => total)).toEqual(['4', '5', '6', '7', '8', '9']);
  });

  it('grows by a row for each stall listed', () => {
    const height = () => {
      const panel = document.querySelector<HTMLElement>('[data-tutorial="nylocas-stall-tracker"]');
      return Number.parseFloat(panel?.style.height ?? '');
    };
    show({});
    const empty = height();
    cleanup();
    show({ stalls: [{ wave: 13, tick: 100, alive: 12 }] });
    expect(height()).toBe(empty + 18);
  });

  it('draws nothing when it is off', () => {
    show({}, false);
    expect(screen.queryByRole('region')).toBeNull();
  });
});
