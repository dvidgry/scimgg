// @vitest-environment happy-dom
import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { TickProgressStore } from '../../core/tickProgressStore';
import type { GodflyInput } from '../../encounters/yamaP3/godflyAutoplay';
import { PrayerType, type SimulationState } from '../../types/simulation';
import { controlOf, useGhostMouse } from '../useGhostMouse';

describe('useGhostMouse', () => {
  it('knows the control each kind of input is made on', () => {
    const inputs: GodflyInput[] = [
      { type: 'castMarkOfDarkness' },
      { type: 'protect', prayer: PrayerType.ProtectMagic },
      { type: 'boost', prayer: PrayerType.Augury },
      { type: 'attackStyle', index: 1 },
      { type: 'use', inventoryIndex: 7 },
      { type: 'equip', inventoryIndex: 4, itemId: 29589 },
      { type: 'special' },
      { type: 'click', target: { kind: 'npc', npcId: 'hand' } },
      { type: 'click', target: { kind: 'tile', tile: [31, 48] } },
    ];
    expect(inputs.map(controlOf)).toMatchObject([
      { kind: 'spell', spell: 'Mark of Darkness' },
      { kind: 'prayer', prayer: PrayerType.ProtectMagic },
      { kind: 'prayer', prayer: PrayerType.Augury },
      { kind: 'attack-style', index: 1 },
      { kind: 'inventory-slot', slot: 7 },
      { kind: 'inventory-slot', slot: 4 },
      { kind: 'special-attack' },
      { kind: 'npc', actorId: 'hand' },
      { kind: 'tile', tile: [31, 48] },
    ]);
  });

  it("hands over each tick's clicks and what comes next, and finds a tile by the scene's projection", () => {
    const { result } = renderHook(() =>
      useGhostMouse({
        worldToClient: () => (x, y) => ({ x: x * 10, y: y * 10 }),
        tickProgress: new TickProgressStore(),
        simulationState: { currentTick: 5, npcs: [] } as unknown as SimulationState,
        openPanel: () => {},
        tickMs: 600,
      }),
    );
    const { show, props } = result.current;
    expect(props.getPlan()).toBeNull();
    show([{ type: 'special' }], { type: 'click', target: { kind: 'tile', tile: [31, 48] } });
    const next = { kind: 'tile', tile: [31, 48] } as const;
    expect(props.getPlan()).toEqual({ clicks: [{ kind: 'special-attack', control: 'orb' }], next });
    // Beside its middle, clear of the countdown there.
    expect(props.resolve(next)).toEqual({ x: 325, y: 493 });
  });
});
