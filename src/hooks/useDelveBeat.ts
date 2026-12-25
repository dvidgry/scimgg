import { useEffect } from 'react';
import type { AudioEngine } from '../audio';
import { beatOf } from '../encounters/doom/delveCall';
import type { DelveLearn } from '../encounters/doom/delveLearn';
import type { SimulationState } from '../types/simulation';

/** Sounds the call as it runs, once a tick. Silent while `learn` is null, and wherever the call is. */
export function useDelveBeat(
  learn: DelveLearn | null,
  simulationState: SimulationState,
  audioEngine: Pick<AudioEngine, 'playMetronomeBeat'>,
): void {
  const { currentTick } = simulationState;
  // biome-ignore lint/correctness/useExhaustiveDependencies: a beat is for a new tick, not for another state of the same one.
  useEffect(() => {
    const call = learn?.view(simulationState).call;
    if (call) audioEngine.playMetronomeBeat(beatOf(call.calls[call.now]));
  }, [learn, currentTick, audioEngine]);
}
