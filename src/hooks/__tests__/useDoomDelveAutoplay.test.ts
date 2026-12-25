// @vitest-environment happy-dom
import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { SimulationEngine } from '../../core/SimulationEngine';
import { type DelveInput, doomDelveInputs } from '../../encounters/doom/delveAutoplay';
import { PrayerType, type SimulationState } from '../../types/simulation';
import { useDoomDelveAutoplay } from '../useDoomDelveAutoplay';

vi.mock('../../encounters/doom/delveAutoplay', () => ({ doomDelveInputs: vi.fn() }));

/** The once-a-tick rules are the shared hook's, held by `useYamaGodflyAutoplay.test.ts`. */
describe('useDoomDelveAutoplay', () => {
  function play(inputs: readonly DelveInput[], enabled = true): unknown[][] {
    vi.mocked(doomDelveInputs).mockReturnValue(inputs);
    const sent: unknown[][] = [];
    const send =
      (name: string) =>
      (...args: unknown[]) =>
        void sent.push([name, ...args]);
    renderHook(() =>
      useDoomDelveAutoplay({
        enabled,
        engineRef: { current: { currentTick: 4 } as unknown as SimulationEngine },
        runAttempt: 1,
        simulationState: { currentTick: 4, playerPosition: [30, 35] } as unknown as SimulationState,
        onTileClick: send('click'),
        onEquipFromInventory: send('equip'),
        onUseItem: send('use'),
        onPrayerChange: send('pray'),
        onBoostPrayerChange: send('boost'),
      }),
    );
    return sent;
  }

  const INPUTS: readonly DelveInput[] = [
    { type: 'protect', prayer: PrayerType.ProtectMagic },
    { type: 'boost', prayer: PrayerType.Rigour },
    { type: 'use', inventoryIndex: 7 },
    { type: 'equip', inventoryIndex: 4, itemId: 29589 },
    { type: 'click', target: { kind: 'npc', npcId: 'larva-1' } },
  ];

  it("sends a tick's inputs in order through the player's own handlers, the click last", () => {
    expect(play(INPUTS)).toEqual([
      ['pray', PrayerType.ProtectMagic],
      ['boost', PrayerType.Rigour],
      ['use', 7],
      ['equip', 4],
      ['click', [30, 35], false, 'larva-1', 'Attack'],
    ]);
    expect(play([{ type: 'click', target: { kind: 'tile', tile: [32, 34] } }])).toEqual([['click', [32, 34]]]);
  });

  it('sends nothing while off', () => {
    expect(play(INPUTS, false)).toEqual([]);
  });
});
