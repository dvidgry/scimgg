import { useCallback, useEffect, useRef, useState } from 'react';
import { DOOM_PHASE_JUMPS } from '../encounters/doom/controls';
import { DelveDrill, type DelveDrillId } from '../encounters/doom/delveDrill';
import type { DelveLearn } from '../encounters/doom/delveLearn';
import type { SimulationState } from '../types/simulation';

interface UseDelveDrillParams {
  /** Learn mode, which says when a part is over; null while it is off, which ends the drill. */
  readonly learn: DelveLearn | null;
  /** The run is the player's own and going: not a replay. */
  readonly isLive: boolean;
  readonly simulationState: SimulationState;
  readonly onRestart: () => void;
  readonly onPhase: (hp: number, phase: string) => void;
}

interface DelveDrillControls {
  readonly drill: DelveDrill | null;
  readonly start: (id: DelveDrillId) => void;
  readonly stop: () => void;
}

/** Repeats a part of the Doom fight until it is stopped or Learn mode goes off (`delveDrill.ts`). */
export function useDelveDrill(params: UseDelveDrillParams): DelveDrillControls {
  const { learn, isLive, simulationState } = params;
  const [drill, setDrill] = useState<DelveDrill | null>(null);
  const latest = useRef(params);
  latest.current = params;

  const start = useCallback((id: DelveDrillId) => {
    setDrill(new DelveDrill(id));
    latest.current.onRestart();
  }, []);
  const stop = useCallback(() => setDrill(null), []);

  const wasLearning = useRef(false);
  useEffect(() => {
    if (wasLearning.current && !learn) setDrill(null);
    wasLearning.current = learn !== null;
  }, [learn]);

  useEffect(() => {
    if (!drill || !learn || !isLive) return;
    const step = drill.next(simulationState, learn.view(simulationState));
    if (step === null) return;
    if (step === 'restart') {
      latest.current.onRestart();
      return;
    }
    const jump = DOOM_PHASE_JUMPS.find(({ phase }) => phase === step);
    if (jump) latest.current.onPhase(jump.hp, jump.phase);
  }, [drill, learn, isLive, simulationState]);

  return { drill: learn ? drill : null, start, stop };
}
