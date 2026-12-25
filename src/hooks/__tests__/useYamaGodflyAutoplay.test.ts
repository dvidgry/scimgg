// @vitest-environment happy-dom
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SimulationEngine } from '../../core/SimulationEngine';
import { type GodflyInput, yamaGodflyInputs } from '../../encounters/yamaP3/godflyAutoplay';
import { PrayerType, type SimulationState } from '../../types/simulation';
import { useYamaGodflyAutoplay } from '../useYamaGodflyAutoplay';

vi.mock('../../encounters/yamaP3/godflyAutoplay', () => ({ yamaGodflyInputs: vi.fn() }));

const ALL_INPUTS: GodflyInput[] = [
  { type: 'castMarkOfDarkness' },
  { type: 'protect', prayer: PrayerType.ProtectMagic },
  { type: 'boost', prayer: PrayerType.Zeal },
  { type: 'attackStyle', index: 1 },
  { type: 'use', inventoryIndex: 7 },
  { type: 'equip', inventoryIndex: 4, itemId: 29589 },
  { type: 'special' },
  { type: 'click', target: { kind: 'npc', npcId: 'yama' } },
];

interface Shown {
  readonly enabled?: boolean;
  /** The engine's tick, and the one on screen where that is behind it. */
  readonly tick?: number;
  readonly shown?: number;
  readonly introActive?: boolean;
  readonly runAttempt?: number;
}

describe('useYamaGodflyAutoplay', () => {
  const sent: unknown[][] = [];
  beforeEach(() => {
    sent.length = 0;
    vi.mocked(yamaGodflyInputs).mockReturnValue(ALL_INPUTS);
  });

  function setup(initial: Shown = {}) {
    const engine = { currentTick: 0 };
    const send =
      (name: string) =>
      (...args: unknown[]) =>
        void sent.push([name, ...args]);
    const props = ({ enabled = true, tick = 0, shown = tick, introActive = false, runAttempt = 1 }: Shown) => {
      engine.currentTick = tick;
      return {
        enabled,
        engineRef: { current: engine as unknown as SimulationEngine },
        runAttempt,
        simulationState: { currentTick: shown, introActive, playerPosition: [30, 35] } as unknown as SimulationState,
        onTileClick: send('click'),
        onEquipFromInventory: send('equip'),
        onUseItem: send('use'),
        onSpecialAttackToggle: send('special'),
        onAttackStyleChange: send('style'),
        onPrayerChange: send('pray'),
        onBoostPrayerChange: send('boost'),
        onMarkOfDarknessCast: send('mark'),
      };
    };
    const { rerender } = renderHook(useYamaGodflyAutoplay, { initialProps: props(initial) });
    return (next: Shown) => rerender(props(next));
  }

  it("sends a tick's inputs in order, the click last", () => {
    setup();
    expect(sent).toEqual([
      ['mark'],
      ['pray', PrayerType.ProtectMagic],
      ['boost', PrayerType.Zeal],
      ['style', 1],
      ['use', 7],
      ['equip', 4],
      ['special'],
      ['click', [30, 35], false, 'yama', 'Attack'],
    ]);
  });

  it('clicks a tile as a walk', () => {
    vi.mocked(yamaGodflyInputs).mockReturnValue([{ type: 'click', target: { kind: 'tile', tile: [32, 34] } }]);
    setup();
    expect(sent).toEqual([['click', [32, 34]]]);
  });

  it('plays a tick once however often it is published, and again after a restart onto it', () => {
    const show = setup();
    show({ tick: 0 });
    expect(sent).toHaveLength(8);
    show({ tick: 1 });
    expect(sent).toHaveLength(16);
    show({ tick: 1, runAttempt: 2 });
    expect(sent).toHaveLength(24);
  });

  it('waits while off, through the intro, and while the screen is behind the fight', () => {
    const show = setup({ enabled: false });
    show({ introActive: true });
    show({ tick: 2, shown: 1 });
    expect(sent).toEqual([]);
    show({ tick: 2 });
    expect(sent).toHaveLength(8);
  });
});
