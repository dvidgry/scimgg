import { yamaGodflyInputs } from '../encounters/yamaP3/godflyAutoplay';
import { type GuideAutoplayParams, sendGuideInput, useGuideAutoplay } from './useGuideAutoplay';

interface UseYamaGodflyAutoplayParams extends GuideAutoplayParams {
  readonly onAttackStyleChange: (index: number) => void;
  readonly onSpecialAttackToggle: () => void;
  readonly onMarkOfDarknessCast: () => void;
}

/** The Yama Godfly Guide's auto mode. */
export function useYamaGodflyAutoplay(params: UseYamaGodflyAutoplayParams): void {
  useGuideAutoplay(params, (state, latest) => {
    for (const input of yamaGodflyInputs(state)) {
      if (input.type === 'castMarkOfDarkness') latest.onMarkOfDarknessCast();
      else if (input.type === 'attackStyle') latest.onAttackStyleChange(input.index);
      else if (input.type === 'special') latest.onSpecialAttackToggle();
      else sendGuideInput(input, state, latest);
    }
  });
}
