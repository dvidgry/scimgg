import { describe, expect, it } from 'vitest';
import { nylocasNpcId } from '../../../npcs/nylocas/constants';
import { PrayerType, type SimulationState } from '../../../types/simulation';
import { NYLOCAS_WEAPONS, type WeaponKey } from '../arsenal';
import { NYLOCAS_KIND } from '../constants';
import { nylocasGuideCues, nylocasGuideInputs } from '../nylocasAutoplay';

const SCYTHE = NYLOCAS_WEAPONS.scythe.itemId;
const AYAK = NYLOCAS_WEAPONS.ayak.itemId;
const ANGLERFISH = 13441;
const FULL_SETUP = [SCYTHE, AYAK, 28254, 21295, 29801, 30753, 30756, 22981, ANGLERFISH].map((id) => ({ id }));

function room(
  { weapon = 'scythe', ticks = 0, wave = 10 }: { weapon?: WeaponKey; ticks?: number; wave?: number } = {},
  rest: Record<string, unknown> = {},
): SimulationState {
  return {
    encounter: {
      kind: NYLOCAS_KIND,
      state: {
        wave,
        now: { weapon, ticks, stand: [34, 25] },
        marks: [
          { npcId: 'after', kind: 'next', ticks: ticks + 5, target: true },
          { npcId: 'beside', kind: 'now', ticks, target: false },
          { npcId: 'a', kind: 'now', ticks, target: true },
        ],
      },
      visuals: {},
    },
    encounterOutcome: { phase: 'active' },
    playerPosition: [32, 25],
    playerIsMoving: false,
    playerHP: 99,
    playerEquipment: { weapon: 26374, head: 11664, body: 13072, legs: 13073 },
    inventory: FULL_SETUP,
    prayerState: { points: 90 },
    boostPrayers: [],
    activePrayer: null,
    attackTarget: null,
    npcs: [],
    ...rest,
  } as unknown as SimulationState;
}
const kinds = (state: SimulationState) => nylocasGuideInputs(state).map(({ type }) => type);
const aggressive = { alive: true, npcTypeId: nylocasNpcId('mage', 1, true) };

describe("the guide's clicks", () => {
  it('are the target once it can be hit, then the one after it', () => {
    expect(nylocasGuideCues(room())).toEqual([
      { target: { kind: 'npc', npcId: 'a' }, ticks: 0 },
      { target: { kind: 'npc', npcId: 'after' }, ticks: 5 },
    ]);
  });

  it('are the tile to wait on before that, until the player stands there', () => {
    expect(nylocasGuideCues(room({ ticks: 2 }))?.[0]).toEqual({ target: { kind: 'tile', tile: [34, 25] }, ticks: 0 });
    expect(nylocasGuideCues(room({ ticks: 2 }, { playerPosition: [34, 25] }))?.[0].target.kind).toBe('npc');
  });

  it('end with the room', () => {
    expect(nylocasGuideCues(room({}, { encounterOutcome: { phase: 'victory' } }))).toBeNull();
  });
});

describe('auto mode', () => {
  it('prays, puts on the weapon and then its armour, and clicks last', () => {
    const inputs = nylocasGuideInputs(room());
    expect(inputs[0]).toEqual({ type: 'boost', prayer: PrayerType.Piety });
    expect(inputs[1]).toEqual({ type: 'equip', inventoryIndex: 0, itemId: SCYTHE });
    expect(inputs.flatMap((input) => (input.type === 'equip' ? [input.itemId] : []))).toEqual([
      SCYTHE,
      28254,
      21295,
      29801,
      30753,
      30756,
      22981,
    ]);
    expect(inputs.at(-1)).toEqual({ type: 'click', target: { kind: 'npc', npcId: 'a' } });
  });

  it('leaves alone what is already on: a prayer pressed again would go off', () => {
    const worn = { weapon: SCYTHE };
    const state = room(
      {},
      { playerEquipment: worn, inventory: [], boostPrayers: [PrayerType.Piety], attackTarget: 'a' },
    );
    expect(nylocasGuideInputs(state)).toEqual([]);
  });

  it('clicks the target again after a bite, which calls the attack off', () => {
    const ready = { playerEquipment: { weapon: SCYTHE }, boostPrayers: [PrayerType.Piety], attackTarget: 'a' };
    const hurt = room({}, { ...ready, playerHP: 30, inventory: [null, { id: ANGLERFISH }] });
    expect(nylocasGuideInputs(hurt)).toEqual([
      { type: 'use', inventoryIndex: 1 },
      { type: 'click', target: { kind: 'npc', npcId: 'a' } },
    ]);
  });

  it('runs to the tile without swapping yet, and lets go of the last target there', () => {
    expect(kinds(room({ ticks: 2 }))).toEqual(['click']);
    const waiting = { playerPosition: [34, 25] };
    expect(kinds(room({ ticks: 2 }, { ...waiting, attackTarget: 'last' }))).toEqual(['click']);
    expect(kinds(room({ ticks: 2 }, waiting))).toEqual([]);
  });

  it('clicks the tile of a run once', () => {
    const running = room({ ticks: 2 }, { playerIsMoving: true });
    expect(nylocasGuideInputs(running, { kind: 'tile', tile: [34, 25] })).toEqual([]);
  });

  it('protects against the aggressive ones from wave 28, or once hurt, and stops when they are gone', () => {
    const protects = (state: SimulationState) => nylocasGuideInputs(state).filter(({ type }) => type === 'protect');
    const magic = [{ type: 'protect', prayer: PrayerType.ProtectMagic }];
    expect(protects(room({ wave: 27 }, { npcs: [aggressive] }))).toEqual([]);
    expect(protects(room({ wave: 28 }, { npcs: [aggressive] }))).toEqual(magic);
    expect(protects(room({ wave: 10 }, { npcs: [aggressive], playerHP: 50 }))).toEqual(magic);
    const praying = { activePrayer: PrayerType.ProtectMagic };
    expect(protects(room({ wave: 28 }, { ...praying, npcs: [aggressive] }))).toEqual([]);
    expect(protects(room({ wave: 28 }, praying))).toEqual(magic);
  });
});
