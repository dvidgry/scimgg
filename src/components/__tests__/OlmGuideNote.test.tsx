// @vitest-environment happy-dom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { OlmCyclePlace, OlmGuidePlan } from '../../encounters/greatOlm/guidePlan';
import type { SimulationState } from '../../types/simulation';
import { OlmGuideNote } from '../OlmGuideNote';

const plan = vi.hoisted(() => ({ current: null as OlmGuidePlan | null }));
vi.mock('../../encounters/greatOlm/olmGuide', () => ({ shownOlmGuide: () => plan.current }));
afterEach(cleanup);

const PLACE: OlmCyclePlace = {
  phase: 'Phase 2, Flame',
  facing: 'facing the middle',
  step: 3,
  ticks: 2,
  due: 'Special',
  tell: 'He just attacked',
  action: 'Be out of his sight before it',
  why: 'He turns, and skips the special',
};

const SCENE = { x: 0, y: 0, width: 1000, height: 800 };

const lines = (current: OlmGuidePlan | null) => {
  plan.current = current;
  const { container } = render(<OlmGuideNote state={{} as SimulationState} scene={SCENE} />);
  return [...container.querySelectorAll('span')].map(({ textContent }) => textContent);
};

describe('OlmGuideNote', () => {
  it('shows his cycle with the step to come marked, how to tell it, what to do and why', () => {
    const fix = { seen: ['Lightning'], now: null, back: 5 };
    expect(lines({ cues: [], cycle: PLACE, fix })).toEqual([
      'Phase 2, Flame, facing the middle',
      'A',
      'N',
      'A',
      'S',
      'Special in 2 ticks',
      'He just attacked',
      'Lightning',
      'Be out of his sight before it',
      'He turns, and skips the special',
      'Back in the loop in 5 ticks',
    ]);
  });

  it('marks the second A as his second attack, not both', () => {
    lines({ cues: [], cycle: { ...PLACE, step: 2 }, fix: null });
    const steps = [...document.querySelectorAll('.olm-guide-note__step')];
    expect(steps.map((step) => step.hasAttribute('aria-current'))).toEqual([false, false, true, false]);
  });

  it('says what the player sees, what to do about it and when they are back', () => {
    const fix = { seen: ['Lightning', 'He faces the middle'], now: 'Get out of his sight', back: 1 };
    expect(lines({ cues: [], cycle: null, fix })).toEqual([
      'Lightning',
      'He faces the middle',
      'Get out of his sight',
      'Back in the loop in 1 tick',
    ]);
  });

  it('gives no countdown to a player who never left the loop, and says nothing in it or without a plan', () => {
    expect(lines({ cues: [], cycle: null, fix: { seen: ['Lightning'], now: 'Carry on', back: 0 } })).toEqual([
      'Lightning',
      'Carry on',
    ]);
    expect(lines({ cues: [], cycle: null, fix: null })).toEqual([]);
    expect(lines(null)).toEqual([]);
  });

  it("keeps to the scene's left, and under the boss health bar where there is no room beside it", () => {
    plan.current = { cues: [], cycle: PLACE, fix: null };
    const placeIn = (scene: { x: number; y: number; width: number; height: number }) => {
      const { container } = render(<OlmGuideNote state={{} as SimulationState} scene={scene} />);
      const { left, top } = (container.firstElementChild as HTMLElement).style;
      return [Number.parseInt(left, 10), Number.parseInt(top, 10)];
    };
    const [left, top] = placeIn(SCENE);
    expect(placeIn({ ...SCENE, x: 300 })).toEqual([left + 300, top]);
    expect(placeIn({ ...SCENE, width: 640 })[1]).toBeGreaterThan(top);
  });
});
