import { describe, expect, it } from 'vitest';
import { NYLOCAS_KIND } from '../../../encounters/nylocas/constants';
import type { NylocasBotState } from '../../../encounters/nylocas/snapshot';
import { encounterScene } from '../../../test/helpers/encounterScene';
import type { SimulationState } from '../../../types/simulation';
import { botFrame, NYLOCAS_MARK_COLORS, NylocasSceneCompositor, nylocasMarks } from '../nylocasSceneBuilder';
import type { SceneOptions } from '../types';

const mark = { npcId: 'a', wave: 13, split: false, weapon: 'scythe', ticks: 0, target: true, called: true } as const;

describe('the marks on what to hit', () => {
  it('names the weapon over the target, and lights its clickbox only when it can be hit', () => {
    expect(nylocasMarks([{ ...mark, kind: 'now' }])).toEqual([
      { npcId: 'a', color: NYLOCAS_MARK_COLORS.now, clickbox: true, label: '13 SCYTHE' },
    ]);
    expect(nylocasMarks([{ ...mark, kind: 'now', ticks: 2 }])).toEqual([
      { npcId: 'a', color: NYLOCAS_MARK_COLORS.now, clickbox: false, label: '13 SCYTHE in 2' },
    ]);
    expect(nylocasMarks([{ ...mark, kind: 'next', ticks: 3 }])).toEqual([
      { npcId: 'a', color: NYLOCAS_MARK_COLORS.soon, clickbox: false, label: '13 SCYTHE in 3' },
    ]);
  });

  it('outlines the others the same attack hits, and gives a teammate’s and a spare one only their number', () => {
    expect(nylocasMarks([{ ...mark, kind: 'now', target: false }])).toEqual([
      { npcId: 'a', color: NYLOCAS_MARK_COLORS.now, clickbox: false, label: '13' },
    ]);
    for (const kind of ['mate', 'other'] as const) {
      expect(nylocasMarks([{ ...mark, kind, split: true }])).toEqual([
        { npcId: 'a', color: NYLOCAS_MARK_COLORS.other, clickbox: false, label: '13s', quiet: true },
      ]);
    }
  });
});

describe('the guide in the scene', () => {
  const marking = (showNylocasGuide: boolean) => {
    const scene = encounterScene(NYLOCAS_KIND, NylocasSceneCompositor);
    const options = { showNylocasGuide } as SceneOptions;
    const state = {
      currentTick: 5,
      playerPosition: [32, 25],
      encounterOutcome: { phase: 'active' },
      encounter: {
        kind: NYLOCAS_KIND,
        state: { marks: [{ ...mark, kind: 'now', ticks: 2 }], now: { ticks: 2, stand: [34, 25] } },
        visuals: {},
      },
    } as unknown as SimulationState;
    const drawn = { marks: scene['npcMarks'](state, options).length, cues: scene['clickCues'](state, options) };
    scene.dispose();
    return drawn;
  };

  it('marks the targets and the tile to wait on, only with the plugin on', () => {
    expect(marking(true)).toEqual({ marks: 1, cues: [{ target: { kind: 'tile', tile: [34, 25] }, ticks: 0 }] });
    expect(marking(false)).toEqual({ marks: 0, cues: null });
  });
});

describe("the bots' bodies", () => {
  const bot: NylocasBotState = {
    role: 'mage',
    previousTile: [30, 25],
    tile: [32, 25],
    path: [
      [31, 25],
      [32, 25],
    ],
    facing: 1536,
    weapon: 'ayak',
    targetId: 'nylo-1',
    attackedId: 'nylo-1',
    vengeance: false,
  };
  const state = (tick: number, bots: readonly NylocasBotState[]) =>
    ({
      currentTick: tick,
      encounter: { kind: NYLOCAS_KIND, state: { bots, marks: [] }, visuals: {} },
    }) as unknown as SimulationState;

  it('run, face and swing as the tick says', () => {
    const frame = botFrame(bot, 7, { weapon: 31113 });
    expect(frame).toMatchObject({ tick: 7, running: true, attackTarget: 'nylo-1' });
    expect(frame.cues).toEqual([expect.objectContaining({ kind: 'attack' })]);
    expect(botFrame({ ...bot, attackedId: null }, 7, { weapon: 31113 }).cues).toEqual([]);
  });

  it('keep the last ticks for a clip still playing, and drop them after a jump', () => {
    const scene = encounterScene(NYLOCAS_KIND, NylocasSceneCompositor);
    const ticks = (tick: number) =>
      scene['companions'](state(tick, [{ ...bot }])).map(({ frames }) => frames.map((frame) => frame.tick));
    expect(ticks(5)).toEqual([[5]]);
    expect(ticks(6)).toEqual([[5, 6]]);
    expect(ticks(20)).toEqual([[20]]);
    expect(scene['companions'](state(21, []))).toEqual([]);
    scene.dispose();
  });

  it('hold the two-handed bow without the ward, and take it back for the staff', () => {
    const scene = encounterScene(NYLOCAS_KIND, NylocasSceneCompositor);
    const worn = (tick: number, weapon: NylocasBotState['weapon']) =>
      scene['companions'](state(tick, [{ ...bot, weapon }]))[0].frames.at(-1)?.equipment;
    expect(worn(1, 'bow')).toMatchObject({ weapon: 20997 });
    expect(worn(1, 'bow')?.shield).toBeUndefined();
    expect(worn(2, 'ayak')).toMatchObject({ weapon: 31113, shield: 27251 });
    scene.dispose();
  });
});
