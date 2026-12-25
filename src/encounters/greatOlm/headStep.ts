import type { Coordinate } from '../../types/simulation';
import {
  isInOlmFov,
  lateralOffset,
  OLM_CYCLE_STEP,
  type OlmCycleStep,
  type OlmHeadDirection,
  type OlmSide,
} from './constants';

/** Everything that decides one of the head's 4-tick steps, but the player's tile. */
export interface OlmHeadStepState {
  readonly side: OlmSide;
  readonly headDirection: OlmHeadDirection;
  readonly step: OlmCycleStep;
  /** An auto skipped by turning on the step before is owed on this one. */
  readonly shiftedAuto: boolean;
  /** Hits that can turn the head, since its last free step: on the Left Claw (Melee Hand)... */
  readonly leftClawHit: boolean;
  /** ...and on the Right Claw (Mage Hand). */
  readonly rightClawHit: boolean;
}

export interface OlmHeadStep {
  /** `turn`: the player was out of sight, so nothing else happens. `free`: in sight, with no attack due. */
  readonly kind: 'turn' | 'attack' | 'free';
  readonly headDirection: OlmHeadDirection;
  readonly shiftedAuto: boolean;
  readonly keepsClawHits: boolean;
  /** The Left Claw's special is not skipped, if one is due and the claw can cast. */
  readonly allowsSpecial: boolean;
}

/** One step of the head, for a player who ended the tick before it on `playerTile` (great-olm-facts-spec.md). */
export function resolveOlmHeadStep(state: OlmHeadStepState, playerTile: Readonly<Coordinate>): OlmHeadStep {
  const { side, headDirection, step, leftClawHit, rightClawHit } = state;
  const s = lateralOffset(side, playerTile[1]);
  const isAutoStep = step === OLM_CYCLE_STEP.AUTO_1 || step === OLM_CYCLE_STEP.AUTO_2;

  // Out of sight: he turns toward the player, with no attack and no special. An auto turned away is owed.
  if (!isInOlmFov(headDirection, side, playerTile)) {
    let turned: OlmHeadDirection = 'MIDDLE';
    if (headDirection === 'MIDDLE' || !isInOlmFov('MIDDLE', side, playerTile)) turned = s < 0 ? 'LEFT' : 'RIGHT';
    else if (headDirection === 'RIGHT' && rightClawHit) turned = 'LEFT';
    else if (headDirection === 'LEFT' && leftClawHit) turned = 'RIGHT';
    return {
      kind: 'turn',
      headDirection: turned,
      shiftedAuto: isAutoStep,
      keepsClawHits: false,
      allowsSpecial: false,
    };
  }

  const allowsSpecial = step === OLM_CYCLE_STEP.SPECIAL;
  if (isAutoStep || state.shiftedAuto) {
    // Pending claw hits survive an ordinary auto, for the next NULL/SPECIAL turn check, but not a
    // shifted auto, which uses up that free slot (solo `cEhyuva1@3222`: a hit before the 3225 shifted
    // auto does not turn the head on the 3233 SPECIAL). An 8-tick expiry fits the recordings as well
    // (great-olm-open-questions.md 17).
    return { kind: 'attack', headDirection, shiftedAuto: false, keepsClawHits: isAutoStep, allowsSpecial };
  }

  // Free slot: claw-hit turning (from MIDDLE or center s = 0), and the return to MIDDLE from a side when
  // standing near the centre without a fresh hit on that side's claw (every phase).
  let turned = headDirection;
  if (headDirection === 'MIDDLE') {
    if (rightClawHit && s <= 0) turned = 'LEFT';
    else if (leftClawHit && s >= 0) turned = 'RIGHT';
  } else if (headDirection === 'RIGHT') {
    if (rightClawHit && s === 0) turned = 'LEFT';
    else if (!leftClawHit && Math.abs(s) <= 2) turned = 'MIDDLE';
  } else {
    if (leftClawHit && s === 0) turned = 'RIGHT';
    else if (!rightClawHit && Math.abs(s) <= 2) turned = 'MIDDLE';
  }
  return { kind: 'free', headDirection: turned, shiftedAuto: false, keepsClawHits: false, allowsSpecial };
}
