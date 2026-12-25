import type { ArenaConfig } from '../../core/arena/ArenaConfig';
import { getArenaAllowUnboundedFallback, getArenaConfig, setArenaConfig } from '../../core/constants';
import { buildOlmArenaConfig, type OlmSide } from './constants';

const floors = new Map<OlmSide, ArenaConfig>();

/**
 * Runs `plan` on Olm's floor with no Flame Wall across it, so what it finds of the game's paths holds for the
 * whole fight and can be kept. A plan has to look out for the walls itself.
 */
export function onOpenFloor<T>(side: OlmSide, plan: () => T): T {
  let floor = floors.get(side);
  if (!floor) {
    floor = buildOlmArenaConfig(side);
    floors.set(side, floor);
  }
  const arena = getArenaConfig();
  const fallback = getArenaAllowUnboundedFallback();
  setArenaConfig(floor, fallback);
  try {
    return plan();
  } finally {
    setArenaConfig(arena, fallback);
  }
}
