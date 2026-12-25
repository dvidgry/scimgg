import { useEffect, useRef, useState } from 'react';
import { DelveLearn } from '../encounters/doom/delveLearn';
import type { DelveLearnProgress } from '../encounters/doom/delveLearnProgress';
import type { SimulationState } from '../types/simulation';

interface UseDelveLearnParams {
  readonly enabled: boolean;
  /** The clicks are the player's own: not auto mode's, nor a replay's. */
  readonly isPlayer: boolean;
  readonly simulationState: SimulationState;
  readonly progress: DelveLearnProgress;
  readonly onProgress: (progress: DelveLearnProgress) => void;
}

/** The Doom guide's Learn mode while it is on, for the scene and the note to read, with its progress kept in settings. */
export function useDelveLearn(params: UseDelveLearnParams): DelveLearn | null {
  const { enabled, isPlayer, simulationState, progress, onProgress } = params;
  const [learn] = useState(() => new DelveLearn(progress));
  learn.isPlayer = isPlayer;
  const onProgressRef = useRef(onProgress);
  onProgressRef.current = onProgress;
  const syncedRef = useRef(progress);

  useEffect(() => {
    if (syncedRef.current !== progress) {
      learn.progress = progress;
      syncedRef.current = progress;
    }
    if (!enabled) return;
    learn.view(simulationState);
    if (learn.progress === progress) return;
    syncedRef.current = learn.progress;
    onProgressRef.current(learn.progress);
  }, [enabled, learn, progress, simulationState]);
  return enabled ? learn : null;
}
