import { doomDelveInputs } from '../encounters/doom/delveAutoplay';
import { type GuideAutoplayParams, sendGuideInput, useGuideAutoplay } from './useGuideAutoplay';

/** The Doom Delve 8 Guide's auto mode. */
export function useDoomDelveAutoplay(params: GuideAutoplayParams): void {
  useGuideAutoplay(params, (state, latest) => {
    for (const input of doomDelveInputs(state)) sendGuideInput(input, state, latest);
  });
}
