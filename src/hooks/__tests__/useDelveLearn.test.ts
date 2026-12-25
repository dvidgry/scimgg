// @vitest-environment happy-dom
import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { DelveLearn } from '../../encounters/doom/delveLearn';
import { NEW_DELVE_LEARN_PROGRESS as NEW } from '../../encounters/doom/delveLearnProgress';
import type { SimulationState } from '../../types/simulation';
import { useDelveLearn } from '../useDelveLearn';

const at = (currentTick: number) => ({ currentTick, encounter: { kind: 'yama_p3' } }) as unknown as SimulationState;
const RUNS = { ...NEW, runs: { help: 'recall', streak: 0 } } as const;

describe('useDelveLearn', () => {
  it('saves progress as it is made, takes up progress set elsewhere, and is null while off', () => {
    const onProgress = vi.fn();
    const props = { enabled: true, isPlayer: true, simulationState: at(1), progress: NEW, onProgress };
    const { result, rerender } = renderHook(useDelveLearn, { initialProps: props });
    const learn = result.current as DelveLearn;
    expect(onProgress).not.toHaveBeenCalled();

    learn.progress = RUNS;
    rerender({ ...props, simulationState: at(2) });
    expect(onProgress).toHaveBeenCalledExactlyOnceWith(RUNS);
    rerender({ ...props, simulationState: at(3), progress: RUNS });
    expect(onProgress).toHaveBeenCalledOnce();

    // Settings reset.
    const reset = { ...NEW };
    rerender({ ...props, simulationState: at(4), progress: reset });
    expect(learn.progress).toBe(reset);
    expect(onProgress).toHaveBeenCalledOnce();

    rerender({ ...props, simulationState: at(5), progress: reset, isPlayer: false });
    expect(learn.isPlayer).toBe(false);
    rerender({ ...props, simulationState: at(6), progress: reset, enabled: false });
    expect(result.current).toBeNull();
  });
});
