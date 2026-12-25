// @vitest-environment happy-dom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { OlmGuidePlan } from '../../encounters/greatOlm/scytheGuide';
import type { SimulationState } from '../../types/simulation';
import { OlmGuideNote } from '../OlmGuideNote';

const plan = vi.hoisted(() => ({ current: null as OlmGuidePlan | null }));
vi.mock('../../encounters/greatOlm/scytheGuide', () => ({ shownOlmGuide: () => plan.current }));
afterEach(cleanup);

const SCENE = { x: 0, y: 0, width: 1000, height: 800 };

const lines = (current: OlmGuidePlan | null) => {
  plan.current = current;
  const { container } = render(<OlmGuideNote state={{} as SimulationState} scene={SCENE} />);
  return [...container.querySelectorAll('span')].map(({ textContent }) => textContent);
};

describe('OlmGuideNote', () => {
  it('says what the player sees, what to do about it and when they are back', () => {
    const fix = { seen: ['Lightning', 'He faces the middle'], now: 'Get out of his sight', back: 1 };
    expect(lines({ cues: [], fix })).toEqual([
      'Lightning',
      'He faces the middle',
      'Get out of his sight',
      'Back in the loop in 1 tick',
    ]);
  });

  it('gives no countdown to a player who never left the loop, and says nothing in it or without a plan', () => {
    expect(lines({ cues: [], fix: { seen: ['Lightning'], now: 'Carry on', back: 0 } })).toEqual([
      'Lightning',
      'Carry on',
    ]);
    expect(lines({ cues: [], fix: null })).toEqual([]);
    expect(lines(null)).toEqual([]);
  });

  it('centers on the scene, and moves over for the orbs where the frame is narrow', () => {
    plan.current = { cues: [], fix: { seen: ['Lightning'], now: 'Carry on', back: 0 } };
    const spanFrom = (orbs: number) => {
      const chrome = [{ x: orbs, y: 0, width: 200, height: 200 }];
      const { container } = render(<OlmGuideNote state={{} as SimulationState} scene={SCENE} chrome={chrome} />);
      const { left, width } = (container.firstElementChild as HTMLElement).style;
      return [Number.parseInt(left, 10), Number.parseInt(left, 10) + Number.parseInt(width, 10)];
    };
    expect(spanFrom(800)).toEqual([340, 660]);
    expect(spanFrom(600)[1]).toBeLessThan(600);
  });
});
