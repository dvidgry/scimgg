import { z } from 'zod';

/** The parts of the fight Learn mode (`delveLearn.ts`) teaches, and how much help the player still gets with each. */
export type DelvePattern = 'boulders' | 'punish' | 'runs' | 'trees' | 'prayers';
export const DELVE_PATTERNS: readonly DelvePattern[] = ['boulders', 'punish', 'prayers', 'runs', 'trees'];

/** `show`: the guide's highlights, the cue and the clicks. `prompt`: the cue and the counts. `recall`: nothing. */
export type DelveHelp = 'show' | 'prompt' | 'recall';
const HELP: readonly DelveHelp[] = ['show', 'prompt', 'recall'];
/** Got right this many times running, a pattern loses a level of help. */
export const RIGHT_TO_ADVANCE = 3;

const patternProgress = z.object({
  help: z.enum(['show', 'prompt', 'recall']),
  /** Times right in a row at this level. */
  streak: z
    .number()
    .int()
    .min(0)
    .max(RIGHT_TO_ADVANCE - 1),
});
export type PatternProgress = Readonly<z.infer<typeof patternProgress>>;
export type DelveLearnProgress = Readonly<Record<DelvePattern, PatternProgress>>;

const NEW: PatternProgress = { help: 'show', streak: 0 };
export const NEW_DELVE_LEARN_PROGRESS: DelveLearnProgress = {
  boulders: NEW,
  punish: NEW,
  runs: NEW,
  trees: NEW,
  prayers: NEW,
};

/** What was stored, any part of it that is not valid starting afresh. */
export function parseDelveLearnProgress(stored: unknown): DelveLearnProgress {
  const parts = z.record(z.string(), z.unknown()).catch({}).parse(stored);
  const read = (pattern: DelvePattern) => patternProgress.catch(NEW).parse(parts[pattern]);
  return {
    boulders: read('boulders'),
    punish: read('punish'),
    runs: read('runs'),
    trees: read('trees'),
    prayers: read('prayers'),
  };
}

export function afterAttempt({ help, streak }: PatternProgress, isRight: boolean): PatternProgress {
  const level = HELP.indexOf(help);
  if (!isRight) return { help: HELP[Math.max(0, level - 1)], streak: 0 };
  if (level === HELP.length - 1) return { help, streak: 0 };
  return streak + 1 < RIGHT_TO_ADVANCE ? { help, streak: streak + 1 } : { help: HELP[level + 1], streak: 0 };
}
