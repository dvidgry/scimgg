import { describe, expect, it, vi } from 'vitest';
import type { SimulationState } from '../../../types/simulation';
import type { GuideTarget } from '../../guideClicks';
import { type DelveInput, doomDelveInputs } from '../delveAutoplay';
import { type DelveCue, doomDelveCues } from '../delveGuide';
import { DelveLearn, type DelveLearnView, type DelvePrayerNote } from '../delveLearn';
import {
  afterAttempt,
  DELVE_PATTERNS,
  type DelveHelp,
  type DelveLearnProgress,
  type DelvePattern,
  NEW_DELVE_LEARN_PROGRESS,
  parseDelveLearnProgress,
} from '../delveLearnProgress';
import { doomOf, newPlayer, play } from './delvePlayer';
import { restoreArenaAfterEach } from './doomTestKit';

vi.setConfig({ testTimeout: 60_000 });
restoreArenaAfterEach();

const allAt = (help: DelveHelp): DelveLearnProgress => {
  const at = { help, streak: 0 };
  return { boulders: at, punish: at, runs: at, trees: at, prayers: at };
};

interface Tick {
  readonly state: SimulationState;
  readonly view: DelveLearnView;
  readonly cues: readonly DelveCue[];
  readonly shown: readonly DelveCue[] | null;
}

/** Plays the guide's own clicks but those `drops` says the player leaves out, to the end of the fight. */
function fight(
  learn: DelveLearn,
  seed: number,
  onTick: (tick: Tick) => void = () => {},
  drops: (input: DelveInput, tick: Tick) => boolean = () => false,
): DelveLearnView {
  const player = newPlayer(seed, true);
  let last: GuideTarget | null = null;
  play(player, (state) => {
    const cues = doomDelveCues(state) ?? [];
    const tick = { state, view: learn.view(state), cues, shown: learn.cues(state, cues) };
    onTick(tick);
    for (const input of doomDelveInputs(state, last)) {
      if (drops(input, tick)) continue;
      player.send(input);
      if (input.type === 'click') last = input.target;
    }
  });
  return learn.view(player.state);
}

describe('Learn mode', () => {
  it.each([1, 2, 3, 4])("finds every pattern in fight %i, and nothing wrong with the guide's own clicks", (seed) => {
    const counts = new Map<DelvePattern, number>();
    const { summary, note } = fight(new DelveLearn(), seed);
    for (const { pattern, miss } of summary ?? []) {
      expect(miss).toBeNull();
      counts.set(pattern, (counts.get(pattern) ?? 0) + 1);
    }
    expect([...counts.keys()].sort()).toEqual([...DELVE_PATTERNS].sort());
    expect(note).toBeNull();
  });

  it('writes each click by the count on which the guide asks for it', () => {
    /** The first count each click came due on, and the counts written beside the clicks, by pattern and cue. */
    const due = new Map<string, number>();
    const written = new Map<string, readonly number[]>();
    for (const seed of [1, 2, 3, 4]) {
      fight(new DelveLearn(), seed, ({ view: { note }, cues: [cue] }) => {
        if (!note) return;
        // A burrow off the circuit names no tile, and its counts are not the pattern's.
        const part = note.pattern === 'runs' ? note.rhythm.beats[0].click : `${note.pattern}, ${note.rhythm.cue}`;
        written.set(
          part,
          note.rhythm.beats.map(({ at }) => at),
        );
        if (cue?.ticks !== 0) return;
        const key = `${part}: ${cue.label}`;
        due.set(key, Math.min(note.count, due.get(key) ?? note.count));
      });
    }
    const first = (part: string, ...labels: string[]) => labels.map((label) => due.get(`${part}: ${label}`));
    const boulders = 'boulders, He throws a rock';
    expect(written.get(boulders)).toEqual([...first(boulders, 'B: boulder here', 'B1: boulder here', 'Dodge'), 10]);
    expect(first(boulders, 'Punish')[0]).toBeGreaterThanOrEqual(9);
    const punish = 'punish, He throws a rock';
    expect(written.get(punish)).toEqual([3, ...first(punish, 'Dodge'), 9]);
    const dive = 'Click D1, and stand there';
    expect(written.get(dive)).toEqual(first(dive, 'D1: lure', 'Out of his way'));
    const slam = 'Click D2, and stand there';
    expect(written.get(slam)).toEqual(first(slam, 'D2: lure on rock', 'Out of his way'));
    const trees = 'trees, The trees are up';
    expect(written.get(trees)).toEqual(first(trees, '1st earth', '2nd earth', 'Under shield'));
  });

  const isTile = ({ target }: DelveCue) => target.kind === 'tile';
  const OWN = ['Punish', '1st earth', '2nd earth'];

  it.each(['prompt', 'recall'] as const)('leaves out what the player is to know at %s, and only that', (help) => {
    let hidden = 0;
    let kept = 0;
    fight(new DelveLearn(allAt(help)), 1, ({ view: { note }, cues, shown }) => {
      if (note?.help !== help) {
        expect(shown).toEqual(cues);
        return;
      }
      expect(shown).not.toEqual([]);
      const own = cues.filter((cue) => isTile(cue) || OWN.includes(cue.label));
      expect(shown ?? []).toEqual(cues.filter((cue) => !own.includes(cue)));
      hidden += own.length;
      kept += shown?.length ?? 0;
    });
    expect(hidden).toBeGreaterThan(20);
    expect(kept).toBeGreaterThan(5);
  });

  const isClickOn = (input: DelveInput, { cues }: Tick, label: string) =>
    input.type === 'click' && cues[0]?.label.startsWith(label);

  it.each([
    { pattern: 'boulders', label: 'B1', miss: /^\d tiles? from B1: click it on its beat$/ },
    { pattern: 'punish', label: 'Punish', miss: /^Halberd late$/ },
    { pattern: 'runs', label: 'D1', miss: /^Not on D1 as he chose his run$/ },
    { pattern: 'trees', label: '2nd earth', miss: /^Second tree late$/ },
  ] as const)('shows the help again once $label is missed, and says why', ({ pattern, label, miss }) => {
    const learn = new DelveLearn(allAt('recall'));
    let missedOn = null as Tick | null;
    let before: DelveHelp | undefined;
    fight(
      learn,
      3,
      (tick) => {
        const { note } = tick.view;
        if (missedOn || note?.pattern !== pattern) return;
        if (note.miss) missedOn = tick;
        else before = note.help;
      },
      (input, tick) => !missedOn && tick.view.note?.pattern === pattern && isClickOn(input, tick, label),
    );
    const { view, cues, shown } = missedOn ?? expect.fail('Never missed');
    expect(before).toBe('recall');
    expect(view.note?.miss).toMatch(miss);
    expect(view.note?.help).toBe('show');
    expect(shown).toEqual(cues);
  });

  it('steps in for a late halberd while there is still time to swing it', () => {
    let left: number | null = null;
    fight(
      new DelveLearn(allAt('recall')),
      3,
      ({ state, view: { note } }) => {
        if (left !== null || note?.miss !== 'Halberd late') return;
        const { encounter } = state;
        if ('charge' in encounter.state && encounter.state.charge)
          left = encounter.state.charge.fireTick - state.currentTick;
      },
      (input, tick) => left === null && isClickOn(input, tick, 'Punish'),
    );
    expect(left).toBe(1);
  });

  it("writes the prayer of each of a throw's orbs on the tick before that orb lands", () => {
    const thrown = new Set<string>();
    fight(new DelveLearn(), 1, ({ state, view: { prayers } }) => {
      if (prayers?.count !== 9) return;
      const orbs = doomOf(state).visuals.upcoming?.orbs.slice(0, 6);
      expect(orbs?.map(({ tick, style }) => ({ at: tick - state.currentTick + 8, style }))).toEqual(
        prayers.beats.map(({ at, style }) => ({ at, style })),
      );
      thrown.add(prayers.beats[0].style);
    });
    expect([...thrown].sort()).toEqual(['magic', 'range']);
  });

  it('shows the prayers again once an orb of a throw is let through, and says which', () => {
    const learn = new DelveLearn(allAt('recall'));
    let missed = null as DelvePrayerNote | null;
    const { summary } = fight(
      learn,
      3,
      ({ view: { prayers } }) => {
        if (prayers?.miss) missed ??= prayers;
        else if (!missed) expect(prayers?.help ?? 'recall').toBe('recall');
      },
      (input, { view: { prayers } }) => !missed && input.type === 'protect' && prayers?.count === 11,
    );
    expect(missed).toMatchObject({ count: 12, help: 'show' });
    expect(missed?.miss).toMatch(/^(Ranged|Magic) orb hit: missed "(range|mage)"$/);
    expect(summary?.filter(({ miss }) => miss !== null).map(({ pattern }) => pattern)).toEqual(['prayers']);
  });

  it('takes help away after three right in a row and gives a level back for a miss', () => {
    let progress = NEW_DELVE_LEARN_PROGRESS.runs;
    const attempts = (...rights: boolean[]) => {
      for (const isRight of rights) progress = afterAttempt(progress, isRight);
      return progress;
    };
    expect(attempts(true, true)).toEqual({ help: 'show', streak: 2 });
    expect(attempts(true)).toEqual({ help: 'prompt', streak: 0 });
    expect(attempts(true, true, true)).toEqual({ help: 'recall', streak: 0 });
    expect(attempts(true)).toEqual({ help: 'recall', streak: 0 });
    expect(attempts(false)).toEqual({ help: 'prompt', streak: 0 });
    expect(attempts(true, false)).toEqual({ help: 'show', streak: 0 });
    expect(attempts(false)).toEqual({ help: 'show', streak: 0 });
  });

  it('shows auto mode everything and learns nothing from it', () => {
    const learn = new DelveLearn(allAt('recall'));
    learn.isPlayer = false;
    let notes = 0;
    const { summary } = fight(learn, 1, ({ view: { note }, cues, shown }) => {
      if (note) notes++;
      expect(note?.help ?? 'show').toBe('show');
      expect(shown).toEqual(cues);
    });
    expect(notes).toBeGreaterThan(50);
    expect(summary).toEqual([]);
    expect(learn.progress).toEqual(allAt('recall'));
  });

  it('judges nothing from ticks it never saw, and starts a new run with a clean summary', () => {
    const states: SimulationState[] = [];
    fight(new DelveLearn(), 1, ({ state }) => states.push(state));
    const learn = new DelveLearn();
    const throwAt = states.findIndex((state) => learn.view(state).note !== null);
    expect(learn.view(states[throwAt + 2]).note).toBeNull();
    const isLeft = states
      .slice(throwAt + 3, throwAt + 14)
      .some((state) => learn.view(state).note?.pattern === 'boulders');
    expect(isLeft).toBe(false);

    for (const state of states) learn.view(state);
    const over = { ...states[states.length - 1], isAlive: false };
    const judged = learn.view({ ...over, currentTick: over.currentTick + 1 }).summary;
    expect(judged).not.toEqual([]);
    // A replay of the run, back to its end screen.
    learn.isPlayer = false;
    learn.view(states[0]);
    learn.isPlayer = true;
    expect(learn.view(over).summary).toEqual(judged);
    learn.view(states[0]);
    expect(learn.view({ ...states[1], isAlive: false }).summary).toEqual([]);
  });

  it('starts afresh any part of its progress that was stored wrong', () => {
    expect(parseDelveLearnProgress(undefined)).toEqual(NEW_DELVE_LEARN_PROGRESS);
    const runs = { help: 'recall', streak: 0 };
    expect(parseDelveLearnProgress({ runs, trees: { help: 'prompt', streak: 3 }, punish: 4 })).toEqual({
      ...NEW_DELVE_LEARN_PROGRESS,
      runs,
    });
  });
});
