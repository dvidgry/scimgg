import { describe, expect, it } from 'vitest';
import { EQUIPMENT_PRESETS } from '../../../data/playerPresets';
import { nylocasNpcId } from '../../../npcs/nylocas/constants';
import { PrayerType, type SimulationState } from '../../../types/simulation';
import { NYLOCAS_WEAPONS, type WeaponKey } from '../arsenal';
import { NYLOCAS_KIND } from '../constants';
import { NYLOCAS_ROLES, type NylocasRole } from '../controls';
import { nextNylocasInput, nylocasGuideCues, nylocasGuideInputs, SWITCH_ITEMS } from '../nylocasAutoplay';
import type { NylocasNextCall } from '../snapshot';

const SCYTHE = NYLOCAS_WEAPONS.scythe.itemId;
const AYAK = NYLOCAS_WEAPONS.ayak.itemId;
const ANGLERFISH = 13441;
const BLADES = NYLOCAS_WEAPONS.sulphur.itemId;
const [FEROCIOUS, OATH_LEGS, RANCOUR, INFERNAL, OATH_BODY, TORVA_HELM] = [22981, 30756, 29801, 21295, 30753, 28254];
const MELEE_SET = [FEROCIOUS, OATH_LEGS, RANCOUR, INFERNAL, OATH_BODY, TORVA_HELM];
const FULL_SETUP = [SCYTHE, AYAK, ...MELEE_SET, ANGLERFISH, BLADES].map((id) => ({ id }));

function room(
  {
    weapon = 'scythe',
    ticks = 0,
    wave = 10,
    role = 'melee',
    ...call
  }: { weapon?: WeaponKey; ticks?: number; wave?: number; role?: NylocasRole } & Pick<
    NylocasNextCall,
    'fullSwitch'
  > = {},
  rest: Record<string, unknown> = {},
): SimulationState {
  return {
    encounter: {
      kind: NYLOCAS_KIND,
      state: {
        role,
        wave,
        now: { weapon, ticks, stand: [34, 25], ...call },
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
    isSpecialAttackActive: false,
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
slotOf.set(OATH_BODY, 'body');
slotOf.set(TORVA_HELM, 'head');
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

  /** Plays `calls` back to back from `role`'s loadout: what is put on for each, and what is worn after it. */
  function play(role: NylocasRole, calls: readonly WeaponKey[]) {
    const { equipment, inventory } = EQUIPMENT_PRESETS.nylocas[role];
    const worn: Record<string, number | null> = { ...equipment };
    const carried = [...inventory];
    return calls.map((weapon) => {
      const items = equips(room({ weapon, role }, { playerEquipment: worn, inventory: carried }));
      for (const itemId of items) wear(worn, carried, itemId);
      return { items, worn: { ...worn } };
    });
  }

  it('puts the whole melee set on over a run of melee hits, three items at most a tick', () => {
    const run = play('melee', ['scythe', 'sulphur', 'scythe', 'sulphur']);
    for (const { items } of run) expect(items.length).toBeLessThanOrEqual(SWITCH_ITEMS);
    expect(Object.values(run[3].worn)).toEqual(expect.arrayContaining(MELEE_SET));
  });

  it.each(NYLOCAS_ROLES)('makes a hit in another style, and the way back, a switch of three at most as %s', (role) => {
    const main = ({ melee: 'sulphur', range: 'pipe', mage: 'barrage' } as const)[role];
    const others = WEAPONS.filter((weapon) => NYLOCAS_WEAPONS[weapon].style !== NYLOCAS_WEAPONS[main].style);
    for (const other of others) {
      const run = play(role, [main, main, main, other, other, main, main]);
      for (const { items } of run) expect(items.length, other).toBeLessThanOrEqual(SWITCH_ITEMS);
      // All of it is on with that one switch, and all of it is back with one more.
      expect(run[4].items, other).toEqual([]);
      expect(run[6].items, other).toEqual([]);
      expect(run[6].worn, other).toEqual(run[2].worn);
    }
  });

  it("puts the ranger's whole melee set on for a full switch, by the tick of the swing, and all of it off again", () => {
    const { equipment, inventory } = EQUIPMENT_PRESETS.nylocas.range;
    const worn: Record<string, number | null> = { ...equipment };
    const carried = [...inventory];
    const act = (weapon: WeaponKey, ticks: number, fullSwitch?: true) => {
      const call = { weapon, ticks, role: 'range', ...(fullSwitch && { fullSwitch }) } as const;
      const rest = { playerPosition: [34, 25], playerEquipment: worn, inventory: carried };
      const items = equips(room(call, rest));
      for (const itemId of items) wear(worn, carried, itemId);
      return items.length;
    };
    act('pipe', 0);
    const before = { ...worn };
    expect([3, 2, 1].map((ticks) => act('scythe', ticks, true))).toEqual([0, 3, 2]);
    act('scythe', 0, true);
    expect(Object.values(worn)).toEqual(expect.arrayContaining([SCYTHE, ...MELEE_SET]));
    // The next hit may be a tick away: nothing of the set is left on for it.
    act('pipe', 0);
    expect(worn).toEqual(before);
    act('scythe', 0);
    expect(worn).toMatchObject({ weapon: SCYTHE, hands: FEROCIOUS, amulet: RANCOUR, head: 11664, body: 13072 });
  });

  it('stays in void around the prefires of waves 4 and 5', () => {
    const dressed = { playerEquipment: { weapon: SCYTHE, hands: FEROCIOUS, legs: OATH_LEGS } };
    expect(equips(room({ wave: 4 }, dressed))).toEqual([]);
    expect(equips(room({ wave: 5 }, dressed))).toEqual([RANCOUR, INFERNAL, OATH_BODY]);
  });

  it('puts a switch on over the ticks before the attack, an item a tick', () => {
    const waiting = { playerPosition: [34, 25], attackTarget: null };
    const putOn = (weapon: WeaponKey, worn: Record<string, number>, carried: ({ id: number } | null)[]) =>
      [3, 2, 1, 0].map((ticks) => {
        const items = equips(room({ weapon, ticks }, { ...waiting, playerEquipment: worn, inventory: carried }));
        for (const itemId of items) wear(worn, carried, itemId);
        return items;
      });
    const melee = { amulet: RANCOUR, cape: INFERNAL, body: OATH_BODY, head: TORVA_HELM };
    // Back to melee as soon as it is next; out of it no sooner than it has to be.
    expect(putOn('scythe', { weapon: AYAK, hands: 8842, legs: 13073, ...melee }, [...FULL_SETUP])).toEqual([
      [SCYTHE],
      [FEROCIOUS],
      [OATH_LEGS],
      [],
    ]);
    const void2 = [{ id: AYAK }, { id: 8842 }, { id: 13073 }];
    expect(putOn('ayak', { weapon: SCYTHE, hands: FEROCIOUS, legs: OATH_LEGS, ...melee }, void2)).toEqual([
      [],
      [AYAK],
      [8842],
      [13073],
    ]);
  });

  it("waits with the mouse on the next item of a close switch, else on the guide's next target", () => {
    const state = room({ ticks: 2 }, { playerPosition: [34, 25] });
    expect(nextNylocasInput(state, nylocasGuideInputs(state))).toMatchObject({ type: 'equip', itemId: RANCOUR });
    expect(nextNylocasInput(room({ ticks: 0 }), [])).toEqual({
      type: 'click',
      target: { kind: 'npc', npcId: 'after' },
    });
  });

  it('presses the special once, after the bulwark is on, and off again for another weapon', () => {
    const sent = (weapon: WeaponKey, wielded: number, isSpecialAttackActive: boolean) => {
      const inputs = nylocasGuideInputs(
        room(
          { ticks: 0, weapon },
          { playerPosition: [34, 25], playerEquipment: { weapon: wielded }, isSpecialAttackActive, attackTarget: 'a' },
        ),
      );
      return inputs.map((input) => (input.type === 'equip' ? input.itemId : input.type));
    };
    const { bulwark, scythe } = NYLOCAS_WEAPONS;
    const putOn = sent('bulwark', scythe.itemId, false);
    expect(putOn.indexOf('special')).toBeGreaterThan(putOn.indexOf(bulwark.itemId));
    expect(putOn.at(-1)).toBe('click');
    expect(sent('bulwark', bulwark.itemId, false)).toContain('special');
    expect(sent('bulwark', bulwark.itemId, true)).not.toContain('special');
    expect(sent('scythe', scythe.itemId, true)).toContain('special');
    expect(sent('scythe', scythe.itemId, false)).not.toContain('special');
  });

  it('turns the offensive prayer off for a long wait, not between two attacks', () => {
    const praying = { boostPrayers: [PrayerType.Piety], playerPosition: [34, 25], inventory: [] };
    const boosts = (ticks: number) =>
      nylocasGuideInputs(room({ ticks }, praying)).filter(({ type }) => type === 'boost');
    expect(boosts(5)).toEqual([{ type: 'boost', prayer: PrayerType.Piety }]);
    expect(boosts(4)).toEqual([]);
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
