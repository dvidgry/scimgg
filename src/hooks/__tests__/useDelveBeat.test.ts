// @vitest-environment happy-dom
import { renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { DelveCall } from '../../encounters/doom/delveCall';
import type { DelveLearn } from '../../encounters/doom/delveLearn';
import type { SimulationState } from '../../types/simulation';
import { useDelveBeat } from '../useDelveBeat';

const KINDS: readonly (DelveCall['kind'] | null)[] = ['click', 'count', 'double', null];

it('sounds the call once a tick, and nothing where it is silent', () => {
  const learn = {
    view: ({ currentTick }: SimulationState) => {
      const kind = KINDS[currentTick];
      return { call: kind && { calls: [{ words: ['a'], kind }], now: 0 } };
    },
  } as unknown as DelveLearn;
  const playMetronomeBeat = vi.fn();
  const engine = { playMetronomeBeat };
  const at = (currentTick: number) => ({ learn, state: { currentTick } as SimulationState });
  const { rerender } = renderHook(({ learn, state }) => useDelveBeat(learn, state, engine), { initialProps: at(0) });
  rerender(at(0));
  for (const tick of [1, 2, 3]) rerender(at(tick));
  expect(playMetronomeBeat.mock.calls).toEqual([['click'], ['tick'], ['double']]);
});
