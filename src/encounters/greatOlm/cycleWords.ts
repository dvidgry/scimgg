import { OLM_CYCLE_STEP, type OlmCycleStep } from './constants';
import type { OlmCyclePlace, UpcomingStep } from './guidePlan';
import type { GreatOlmPublicState } from './snapshot';

/** The Olm Guide's words for his A N A S cycle: attack, nothing, attack, special, a step every 4 ticks. */

const FACING = {
  LEFT: 'facing the Mage Hand',
  MIDDLE: 'facing the middle',
  RIGHT: 'facing the Melee Hand',
} as const;

const ELEMENT = { acid: 'Acid', crystal: 'Crystal', flame: 'Flame', empowered: 'all elements' } as const;

const NAME: Readonly<Record<OlmCycleStep, string>> = {
  [OLM_CYCLE_STEP.AUTO_1]: '1st attack',
  [OLM_CYCLE_STEP.NULL]: 'Nothing',
  [OLM_CYCLE_STEP.AUTO_2]: '2nd attack',
  [OLM_CYCLE_STEP.SPECIAL]: 'Special',
};

/** Counted from his S, as an attack he skipped or owed leaves no other count to go by. */
const TELL: Readonly<Record<OlmCycleStep, string>> = {
  [OLM_CYCLE_STEP.AUTO_1]: 'Special cast or skipped, or he rose',
  [OLM_CYCLE_STEP.NULL]: 'He attacked 1 step after S or rise',
  [OLM_CYCLE_STEP.AUTO_2]: 'His N went, 2 steps after S or rise',
  [OLM_CYCLE_STEP.SPECIAL]: 'He attacked 3 steps after S or rise',
};

/** Describes the step `next` is, which `olm` has still to take. */
export function describeCycle(olm: GreatOlmPublicState, next: UpcomingStep): OlmCyclePlace {
  const { step } = next;
  const ticks = olm.headActionTicks ?? 0;
  const isOwed = olm.shiftedAuto;
  const element = olm.element && olm.element in ELEMENT ? ELEMENT[olm.element as keyof typeof ELEMENT] : null;
  return {
    phase: element ? `Phase ${olm.phase}, ${element}` : `Phase ${olm.phase}`,
    facing: FACING[olm.headDirection],
    step,
    ticks,
    due: !isOwed ? NAME[step] : step === OLM_CYCLE_STEP.SPECIAL ? 'Special + A' : 'Owed attack',
    tell: isOwed ? 'He turned, so he owes an attack' : TELL[step],
    ...answerTo(next, isOwed),
  };
}

function answerTo({ kind, step, special }: UpcomingStep, isOwed: boolean): Pick<OlmCyclePlace, 'action' | 'why'> {
  if (kind === 'turn') return { action: 'Be out of his sight before it', why: whatTurningDoes(step, isOwed) };
  if (special) {
    return {
      action: 'Too late to hide: answer it',
      why: kind === 'attack' ? 'He sees you: attack and special' : 'He sees you, so the special comes',
    };
  }
  if (kind === 'free') return { action: 'Keep hitting', why: 'Nothing comes; hits can turn him' };
  return {
    action: 'Stay in his sight and take it',
    why: isOwed ? 'Then he owes you nothing' : 'Hiding only delays it a step',
  };
}

function whatTurningDoes(step: OlmCycleStep, isOwed: boolean): string {
  if (step === OLM_CYCLE_STEP.SPECIAL) return isOwed ? 'He turns, and skips both' : 'He turns, and skips the special';
  if (step !== OLM_CYCLE_STEP.NULL) return 'He turns, and owes it next step';
  return isOwed ? 'He turns, and the owed A is gone' : 'He turns, ready for his next step';
}
