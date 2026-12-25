// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { delveLessons } from '../../encounters/doom/delveLearn';
import { DeathModal } from '../DeathModal';
import { VictoryModal } from '../VictoryModal';
import { makeProps } from './VictoryModal.fixtures';

afterEach(cleanup);

const missed = { pattern: 'runs', help: 'show', miss: 'In his way as he ran' } as const;
const lessons = delveLessons([missed, missed, { ...missed, help: 'recall', miss: null }]);
const shown = () => screen.queryByRole('region', { name: 'Learn mode' })?.textContent;

describe('OutcomeLessons', () => {
  it('sums up each part of the fight, each miss once, on either end screen', () => {
    const text = 'Learn modeBurrow1 of 3 right, 1 unaidedIn his way as he ran';
    render(<VictoryModal {...makeProps({ lessons })} />);
    expect(shown()).toBe(text);
    cleanup();
    render(<DeathModal visible failedCondition="Death" damageHistory={[]} onRestart={vi.fn()} lessons={lessons} />);
    expect(shown()).toBe(text);
  });

  it('is not there with nothing judged', () => {
    render(<VictoryModal {...makeProps({ lessons: delveLessons([]) })} />);
    expect(shown()).toBeUndefined();
  });
});
