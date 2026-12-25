// @vitest-environment happy-dom
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PointerTarget } from '../../training/pointer';
import { GhostMouse } from '../GhostMouse';
import type { GhostMousePlan } from '../ghostMouseMotion';

const AT = { tile: { x: 100, y: 200 }, npc: { x: 300, y: 400 }, 'special-attack': { x: 500, y: 60 } };
const TILE: PointerTarget = { kind: 'tile', tile: [31, 48] };
const HAND: PointerTarget = { kind: 'npc', actorId: 'hand' };
const SPECIAL: PointerTarget = { kind: 'special-attack', control: 'orb' };

describe('GhostMouse', () => {
  let plan: GhostMousePlan | null;
  beforeEach(() => {
    plan = null;
    vi.useFakeTimers();
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });
  const mount = () =>
    render(
      <GhostMouse
        getPlan={() => plan}
        resolve={({ kind }) => AT[kind as keyof typeof AT] ?? null}
        openPanel={() => {}}
        tickMs={600}
      />,
    );
  const run = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
  const arrow = () => document.querySelector<HTMLElement>('[data-testid="ghost-mouse-arrow"]');
  const marks = () =>
    [...document.querySelectorAll('[data-click-type]')].map((el) => el.getAttribute('data-click-type'));

  it('shows nothing before the first tick, then the arrow on what it waits to click', () => {
    mount();
    run(100);
    expect(arrow()).toBeNull();
    plan = { clicks: [], next: TILE };
    run(1200);
    expect(arrow()?.style.transform).toContain('100px, 200px');
    expect(marks()).toEqual([]);
  });

  it("marks each click in the game's colors, and clears it", () => {
    mount();
    plan = { clicks: [TILE, HAND, SPECIAL], next: null };
    run(560);
    expect(marks()).toEqual(['yellow', 'red', 'ui']);
    run(1200);
    expect(marks()).toEqual([]);
  });
});
