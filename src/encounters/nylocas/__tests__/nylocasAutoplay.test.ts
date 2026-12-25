import { describe, expect, it } from 'vitest';
import { EQUIPMENT_PRESETS } from '../../../data/playerPresets';
import { nylocasNpcId } from '../../../npcs/nylocas/constants';
import { PrayerType, type SimulationState } from '../../../types/simulation';
import { NYLOCAS_WEAPONS, type WeaponKey } from '../arsenal';
import { NYLOCAS_KIND } from '../constants';
import { NYLOCAS_ROLES, type NylocasRole } from '../controls';
import { nextNylocasInput, nylocasGuideCues, nylocasGuideInputs, SWITCH_ITEMS } from '../nylocasAutoplay';

const SCYTHE = NYLOCAS_WEAPONS.scythe.itemId;
const AYAK = NYLOCAS_WEAPONS.ayak.itemId;
const ANGLERFISH = 13441;
const BLADES = NYLOCAS_WEAPONS.sulphur.itemId;
const [FEROCIOUS, OATH_LEGS, RANCOUR, INFERNAL] = [22981, 30756, 29801, 21295];
const FULL_SETUP = [SCYTHE, AYAK, 28254, INFERNAL, RANCOUR, 30753, OATH_LEGS, FEROCIOUS, ANGLERFISH, BLADES].map(
  (id) => ({ id }),
);

function room(
  {
    weapon = 'scythe',
    ticks = 0,
    wave = 10,
    role = 'melee',
  }: { weapon?: WeaponKey; ticks?: number; wave?: number; role?: NylocasRole } = {},
  rest: Record<string, unknown> = {},
): SimulationState {
  return {
    encounter: {
      kind: NYLOCAS_KIND,
      state: {
        role,
        wave,
        now: { weapon, ticks, stand: [34, 25] },
        next: { weapon: 'sulphur', ticks: ticks + 5, stand: [34, 25] },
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
const WEAPONS = Object.keys(NYLOCAS_WEAPONS) as WeaponKey[];
const slotOf = new Map(
  Object.values(EQUIPMENT_PRESETS.nylocas).flatMap(({ equipment }) =>
    Object.entries(equipment).map(([slot, id]) => [id, slot] as const),
  ),
);
for (const id of [FEROCIOUS, 31106]) slotOf.set(id, 'hands');
slotOf.set(OATH_LEGS, 'legs');
for (const id of [RANCOUR, 12002]) slotOf.set(id, 'amulet');
slotOf.set(INFERNAL, 'cape');
/** Takes `itemId` out of the inventory and puts it on, a two-handed weapon and an off-hand in place of each other. */
function wear(worn: Record<string, number | null>, carried: ({ id: number } | null)[], itemId: number): void {
  const slot = slotOf.get(itemId) ?? 'weapon';
  const at = carried.findIndex((item) => item?.id === itemId);
  const old = worn[slot];
  carried[at] = old ? { id: old } : null;
  worn[slot] = itemId;
  if (slot === 'weapon' && worn.shield && ![AYAK, NYLOCAS_WEAPONS.barrage.itemId].includes(itemId)) {
    carried[carried.indexOf(null)] = { id: worn.shield };
    worn.shield = null;
  }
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
  const equips = (state: SimulationState) =>
    nylocasGuideInputs(state).flatMap((input) => (input.type === 'equip' ? [input.itemId] : []));

  it('prays, switches the weapon and then two more, and clicks last', () => {
    const inputs = nylocasGuideInputs(room());
    expect(inputs[0]).toEqual({ type: 'boost', prayer: PrayerType.Piety });
    expect(inputs[1]).toEqual({ type: 'equip', inventoryIndex: 0, itemId: SCYTHE });
    expect(equips(room())).toEqual([SCYTHE, FEROCIOUS, OATH_LEGS]);
    expect(inputs.at(-1)).toEqual({ type: 'click', target: { kind: 'npc', npcId: 'a' } });
  });

  it.each(NYLOCAS_ROLES)('never switches more than three items at once as %s', (role) => {
    const { equipment, inventory } = EQUIPMENT_PRESETS.nylocas[role];
    for (const from of WEAPONS) {
      for (const to of WEAPONS) {
        const worn = { ...equipment };
        const carried = [...inventory];
        for (const weapon of [from, to]) {
          const state = room({ weapon, role }, { playerEquipment: worn, inventory: carried });
          const items = equips(state);
          expect(items.length, `${from} to ${to}`).toBeLessThanOrEqual(SWITCH_ITEMS);
          for (const itemId of items) wear(worn, carried, itemId);
          // All of it is on with that one switch.
          expect(equips(room({ weapon, role }, { playerEquipment: worn, inventory: carried }))).toEqual([]);
        }
      }
    }
  });

  it('puts the switch on over the ticks before the attack, an item a tick', () => {
    const waiting = { playerPosition: [34, 25], attackTarget: null };
    const worn: Record<string, number> = { weapon: AYAK, hands: 8842, legs: 13073, amulet: RANCOUR, cape: INFERNAL };
    const carried = [...FULL_SETUP];
    const put: number[][] = [];
    for (const ticks of [3, 2, 1, 0]) {
      const items = equips(room({ ticks }, { ...waiting, playerEquipment: worn, inventory: carried }));
      put.push(items);
      for (const itemId of items) wear(worn, carried, itemId);
    }
    expect(put).toEqual([[], [SCYTHE], [FEROCIOUS], [OATH_LEGS]]);
  });

  it('puts on what stays on while there is nothing to hit yet', () => {
    expect(equips(room({ ticks: 6 }))).toEqual([RANCOUR, INFERNAL]);
  });

  it("waits with the mouse on the next item of a close switch, else on the guide's next target", () => {
    const state = room({ ticks: 2 }, { playerPosition: [34, 25] });
    expect(nextNylocasInput(state, nylocasGuideInputs(state))).toMatchObject({ type: 'equip', itemId: FEROCIOUS });
    expect(nextNylocasInput(room({ ticks: 0 }), [])).toEqual({
      type: 'click',
      target: { kind: 'npc', npcId: 'after' },
    });
  });

  it('casts what the room calls for, before its click', () => {
    const state = room({}, { playerEquipment: { weapon: SCYTHE }, inventory: [], boostPrayers: [PrayerType.Piety] });
    const cast = { spell: 'Spellbook Swap', choice: 'arceuus' };
    Object.assign(state.encounter.state, { cast });
    expect(nylocasGuideInputs(state)).toEqual([
      { type: 'cast', ...cast },
      { type: 'click', target: { kind: 'npc', npcId: 'a' } },
    ]);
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

  it('runs to the tile, and lets go of the last target there', () => {
    const ready = { playerEquipment: { weapon: SCYTHE }, inventory: [] };
    expect(kinds(room({ ticks: 2 }, ready))).toEqual(['click']);
    const waiting = { ...ready, playerPosition: [34, 25] };
    expect(kinds(room({ ticks: 2 }, { ...waiting, attackTarget: 'last' }))).toEqual(['click']);
    expect(kinds(room({ ticks: 2 }, waiting))).toEqual([]);
  });

  it('clicks the tile of a run once', () => {
    const running = room({ ticks: 2 }, { playerIsMoving: true, inventory: [] });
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
