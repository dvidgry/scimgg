import { describe, expect, it, vi } from 'vitest';
import type { GuideTarget } from '../../guideClicks';
import { DOOM_PHASE_JUMPS } from '../controls';
import { type DelveInput, doomDelveInputs } from '../delveAutoplay';
import { DelveDrill, type DelveDrillId } from '../delveDrill';
import { DelveLearn } from '../delveLearn';
import { newPlayer } from './delvePlayer';
import { restoreArenaAfterEach } from './doomTestKit';

vi.setConfig({ testTimeout: 60_000 });
restoreArenaAfterEach();

/** Drills with auto mode's own clicks, starting the fight again as the app does; returns every step it took. */
function practice(id: DelveDrillId, ticks: number, drops: (input: DelveInput) => boolean = () => false) {
  const drill = new DelveDrill(id);
  const learn = new DelveLearn();
  let seed = 1;
  let player = newPlayer(seed, true);
  let last: GuideTarget | null = null;
  const steps: string[] = [];
  let judged = 0;
  let missed: string[] = [];
  for (let tick = 0; tick < ticks; tick++) {
    const { state } = player;
    const view = learn.view(state);
    const step = drill.next(state, view);
    if (step === 'restart') {
      steps.push(step);
      player = newPlayer(++seed, true);
      last = null;
      continue;
    }
    if (step) {
      steps.push(step);
      const { hp, phase } = DOOM_PHASE_JUMPS.find((jump) => jump.phase === step) ?? expect.fail(step);
      player.engine.applyAction({ type: 'applyBossHpPreset', hp, phase });
    }
    for (const input of doomDelveInputs(state, last)) {
      if (drops(input)) continue;
      player.send(input);
      if (input.type === 'click') last = input.target;
    }
    player.advance();
    for (const { pattern, miss } of view.results) {
      judged++;
      if (miss) missed = [...missed, `${pattern}: ${miss}`];
    }
  }
  return { steps, round: drill.round, judged, missed };
}

describe("the Doom guide's drills", () => {
  it.each([
    ['boulders', ['restart', 'restart', 'restart']],
    ['punish', ['opening', 'opening', 'opening', 'restart', 'opening']],
    ['shield', ['shield', 'shield', 'shield']],
    ['runs', ['burrow', 'restart', 'burrow', 'restart']],
    ['trees', ['shockwaves', 'shockwaves', 'shockwaves']],
    ['circuit', ['burrow', 'restart', 'burrow', 'restart']],
  ] as const)('repeats %s, with what has to come before it', (id, steps) => {
    const practiced = practice(id, 320);
    expect(practiced.steps.slice(0, steps.length)).toEqual(steps);
    expect(practiced.round).toBeGreaterThan(2);
    expect(practiced.missed).toEqual([]);
    if (id !== 'shield') expect(practiced.judged).toBeGreaterThan(0);
  });

  it('starts over when the rocks the burrow needs were not placed', () => {
    const isTile = (input: DelveInput) => input.type === 'click' && input.target.kind === 'tile';
    expect(new Set(practice('runs', 120, isTile).steps)).toEqual(new Set(['restart']));
  });
});
