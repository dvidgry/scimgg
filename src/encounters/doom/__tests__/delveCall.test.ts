import { describe, expect, it, vi } from 'vitest';
import type { GuideTarget } from '../../guideClicks';
import { doomDelveInputs } from '../delveAutoplay';
import { beatOf, callNow, type DelveCall } from '../delveCall';
import { ATTACKS, BOULDERS, DelveLearn, PUNISH, rockPrayers } from '../delveLearn';
import type { DelveHelp } from '../delveLearnProgress';
import { DELVE_PAGES, type DelveLessonId } from '../delvePatternBook';
import { newPlayer, play } from './delvePlayer';
import { restoreArenaAfterEach } from './doomTestKit';

vi.setConfig({ testTimeout: 60_000 });
restoreArenaAfterEach();

const say = (calls: readonly DelveCall[]) => calls.map(({ words }) => words.join(' + ')).join(', ');
const page = (id: DelveLessonId) => DELVE_PAGES.find((one) => one.id === id) ?? expect.fail(id);

const at = (count: number, help: DelveHelp, prayerHelp: DelveHelp, isCharged = true, rhythm = BOULDERS) =>
  callNow({
    note: { pattern: 'boulders', rhythm, count, isCharged, help },
    prayers: { count, beats: rockPrayers('range'), help: prayerHelp, miss: null },
    sinceAttack: null,
    attacks: ATTACKS,
    prayerHelp,
  });

describe("the Doom guide's call", () => {
  it('says each part a word a tick, and both clicks where two fall on one', () => {
    expect(say(page('attacks').calls.slice(0, 8))).toBe('attack, 2, 3, pray, attack, 2, 3, pray');
    expect(say(page('boulders').calls)).toBe(
      'B, 2, 3, 4, 5, B1, 2, 3, dodge, mage, range + hit, mage, wait, range, mage, 2, 3',
    );
    expect(say(page('punish').calls)).toBe(
      'throw, 2, 3, hit, 2, 3, dodge, 2, 3, mage + dodge, range, mage, wait, range, mage, 2, 3',
    );
    expect(say(page('runs').calls.slice(0, 24))).toBe(
      'D1, 2, 3, 4, 5, 6, 7, hide, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, D2, 2, 3, hide, 2',
    );
    expect(say(page('trees').calls.slice(9, 20))).toBe(
      'dodge, 2, 3, mage + dodge, range, mage, tree, range, mage, 2, shield',
    );
  });

  it('asks for a click wherever the recorded player made one that it names, and for no prayer that is up', () => {
    for (const { id, frames, calls } of DELVE_PAGES) {
      if (id === 'attacks' || id === 'shield') continue;
      for (const [index, { words, kind }] of calls.entries()) {
        const isPrayer = words.some((word) => word === 'mage' || word === 'range');
        const others = words.filter((word) => word !== 'mage' && word !== 'range').length;
        if (isPrayer) expect(frames[index].prayed, `${id} ${index}`).not.toBeNull();
        if ((kind === 'click' || kind === 'double') && others > 0)
          expect(frames[index].click, `${id} ${index}`).not.toBeNull();
        if (kind === 'hold') expect(frames[index].prayed, `${id} ${index}`).toBeNull();
      }
    }
  });

  it('leaves the halberd out of a throw he does not charge after', () => {
    const calls = (isCharged: boolean) => say(at(0, 'show', 'show', isCharged, PUNISH)?.calls ?? []);
    expect(calls(true)).toBe('throw, 2, 3, hit, 2, 3, dodge');
    expect(calls(false)).toBe('throw, 2, 3, 4, 5, 6, dodge');
  });

  it('keeps the beat but not the words at a prompt, and is silent once all of it is known', () => {
    const words = (help: DelveHelp, prayerHelp: DelveHelp) => say(at(7, help, prayerHelp)?.calls ?? []);
    expect(words('show', 'show')).toBe('2, 3, dodge, range, mage + hit, range, wait, mage');
    expect(words('prompt', 'prompt')).toBe('2, 3, click, pray, pray + click, pray, wait, pray');
    expect(words('show', 'recall')).toBe('2, 3, dodge, ?, ? + hit, ?, wait, ?');
    expect(at(7, 'recall', 'recall')).toBeNull();
  });

  it('sounds a click over the count, and two clicks apart from one', () => {
    expect(page('boulders').calls.slice(8, 13).map(beatOf)).toEqual(['click', 'click', 'double', 'click', 'tick']);
  });

  it('runs through a whole fight, saying a prayer on every tick one of a throw is due', () => {
    const learn = new DelveLearn();
    const player = newPlayer(1, true);
    let last: GuideTarget | null = null;
    let prayers = 0;
    let bars = 0;
    play(player, (state) => {
      const { note, prayers: thrown, call } = learn.view(state);
      const now = call?.calls[call.now];
      const beat = thrown?.beats.find((one) => one.at === thrown.count);
      if (beat && !beat.isHeld) {
        prayers++;
        const words = { show: beat.style === 'magic' ? 'mage' : 'range', prompt: 'pray', recall: '?' };
        if (now) expect(now.words[0]).toBe(words[thrown?.help ?? 'show']);
      }
      if (!note && !thrown && now?.words[0] === 'pray') bars++;
      for (const input of doomDelveInputs(state, last)) {
        player.send(input);
        if (input.type === 'click') last = input.target;
      }
    });
    expect(prayers).toBeGreaterThan(10);
    expect(bars).toBeGreaterThan(2);
  });
});
