import { describe, expect, it, vi } from 'vitest';
import { DELVE_LESSONS, DELVE_PAGES, type DelveLessonId, type DelvePage, RECORDED_FROM } from '../delvePatternBook';
import { tileDistance } from '../delvePlanner';
import { type DelveFrame, storeFrames } from '../delveRecording';
import { restoreArenaAfterEach } from './doomTestKit';
import { recordFight } from './recordDelve';

vi.setConfig({ testTimeout: 60_000 });
restoreArenaAfterEach();

/** Counted from the part's first tick, but for the burrow, which Learn mode counts afresh from each slam. */
function record(id: DelveLessonId) {
  const { seed, from, until } = RECORDED_FROM[id];
  const { ticks, hits } = recordFight(seed);
  let last = -1;
  const frames = ticks
    .filter(({ tick }) => tick >= from && tick <= until)
    .map(({ tick, pattern, ...frame }): DelveFrame => {
      last = id === 'runs' && pattern === 'runs' ? frame.count : last + 1;
      return { ...frame, count: last };
    });
  return { frames, hits: hits.filter(({ tick }) => tick >= from && tick <= until) };
}

const page = (id: DelveLessonId): DelvePage => DELVE_PAGES.find((one) => one.id === id) ?? expect.fail(id);
const at = (id: DelveLessonId, text: string) =>
  page(id).frames.flatMap(({ events }, index) => (events.some((event) => event.includes(text)) ? [index] : []));

describe('the Doom pattern book', () => {
  // Run with `-u` after a change to the fight or the guide, and read the new pages through.
  it('shows fights as the engine and the guide play them', async () => {
    const lines = DELVE_LESSONS.map((id) => {
      const { frames } = record(id);
      const rows = storeFrames(frames).map((frame) => `    ${JSON.stringify(frame)}`);
      return `  ${JSON.stringify(id)}: [\n${rows.join(',\n')}\n  ]`;
    });
    await expect(`{\n${lines.join(',\n')}\n}\n`).toMatchFileSnapshot('../delveRecordings.json');
  });

  it.each(DELVE_LESSONS)('shows %s played without a hit from him getting through', (id) => {
    const { hits } = record(id);
    expect(hits.filter(({ source, damage, prayed }) => damage > 0 && source.startsWith('Doom') && !prayed)).toEqual([]);
  });

  it('counts his attacks, rocks, runs and waves as its text says', () => {
    expect(at('attacks', 'He attacks')).toEqual([0, 4, 8, 12]);
    expect(at('attacks', 'orb lands')).toEqual([5, 9, 13]);
    for (const id of ['boulders', 'punish'] as const) expect(at(id, 'shatters')).toEqual([6, 9]);
    expect(at('boulders', 'orb lands')).toEqual([10, 11, 12, 13, 14, 15]);
    const waves = at('trees', 'wave lands');
    expect(waves).toEqual([21, 23, 25, 27, 29]);
    const { frames } = page('runs');
    expect(at('runs', 'He runs').map((index) => frames[index].count)).toEqual([11, 7, 7]);
    expect(at('runs', 'His eye').map((index) => frames[index].count)).toEqual([8, 4, 4]);
  });

  it('teaches the clicks that were made: each written beat has one on its count', () => {
    for (const { id, frames, rhythmOf } of DELVE_PAGES) {
      const made = frames.filter(({ click, prayed }) => click || prayed);
      for (const [index, { count }] of frames.entries()) {
        if (count !== 0) continue;
        for (const beat of rhythmOf(index).beats) {
          expect(made, `${id} ${beat.at}`).toContain(frames[index + beat.at]);
        }
      }
    }
  });

  it('takes the recorded click as right wherever it asks for one, and one that misses the point as wrong', () => {
    for (const { id, frames, asks } of DELVE_PAGES) {
      for (const { index, prompt, answer } of asks) {
        const { click, praying, prayed, you } = frames[index];
        if (answer.kind === 'tile') {
          expect(answer.isRight(click?.tile ?? [0, 0]), `${id}: ${prompt}`).toBe(true);
          // After his first slam the player is on D2 already.
          expect(answer.isRight(id === 'runs' ? [43, 25] : you), `${id}: ${prompt}`).toBe(false);
        } else expect(prayed ?? praying, `${id} ${index}`).toBe(answer.style);
      }
    }
    expect(page('boulders').asks).toHaveLength(10);
  });

  it('takes any far tree as the first, and none so near that the shield comes too soon', () => {
    const { frames, asks } = page('trees');
    const { index, answer } = asks[0];
    if (answer.kind !== 'tile') expect.fail(answer.kind);
    const { trees, you } = frames[index];
    const away = (tree: (typeof trees)[number]) => tileDistance(tree, you);
    const right = trees.filter((tree) => answer.isRight(tree)).map(away);
    const wrong = trees.filter((tree) => !answer.isRight(tree)).map(away);
    expect(Math.min(...right)).toBeGreaterThanOrEqual(8);
    expect(Math.max(...wrong)).toBeLessThan(8);
  });
});
