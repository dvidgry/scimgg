import { describe, expect, it } from 'vitest';
import { canCastSpell, hasRune } from '../../core/combat/runeAvailability';
import { NYLOCAS_KIND } from '../../encounters/catalog';
import { NYLOCAS_WEAPONS } from '../../encounters/nylocas/arsenal';
import { NYLOCAS_CALLS } from '../../encounters/nylocas/calls';
import { NYLOCAS_THRALL } from '../../encounters/nylocas/casts';
import { NYLOCAS_ROLES } from '../../encounters/nylocas/controls';
import { getDefaultLoadout } from '../../hooks/encounterLoadoutStorage';
import { findEquipmentCatalogItem } from '../equipmentCatalog';
import { isVerifiedEquipmentPiece } from '../equipmentSupport';
import { findInventoryItem } from '../inventoryItemCatalog';
import { EQUIPMENT_PRESETS } from '../playerPresets';
import { DEATH_CHARGE_SPELL, RUNE, SPELLBOOK_SWAP_SPELL, VENGEANCE_OTHER_SPELL, VENGEANCE_SPELL } from '../spellRunes';

const presets = EQUIPMENT_PRESETS[NYLOCAS_KIND];
const SETS = [...NYLOCAS_ROLES, 'meleeTorva'] as const;
const nameOf = (id: number) => findInventoryItem(id)?.name ?? findEquipmentCatalogItem(id)?.name;

describe('the Nylocas loadouts', () => {
  it('has one for each role, melee in void first so it is the default, and the Torva set', () => {
    expect(Object.keys(presets)).toEqual([...NYLOCAS_ROLES, 'meleeTorva', 'naked']);
    expect(getDefaultLoadout(NYLOCAS_KIND).equipment).toEqual(presets.melee.equipment);
  });

  it.each(SETS)('%s has cataloged, supported items in 28 slots', (role) => {
    const { equipment, inventory } = presets[role];
    expect(inventory).toHaveLength(28);
    for (const id of [...Object.values(equipment), ...inventory.map((item) => item?.id)]) {
      if (typeof id !== 'number') continue;
      expect(nameOf(id), `item ${id}`).toBeDefined();
      const gear = findEquipmentCatalogItem(id);
      // An unsupported weapon attacks as if unarmed.
      if (gear) expect(isVerifiedEquipmentPiece(gear), gear.name).toBe(true);
    }
  });

  it.each(SETS)('%s carries every weapon its calls name', (set) => {
    const { equipment, inventory } = presets[set];
    const role = set === 'meleeTorva' ? 'melee' : set;
    const carried = new Set([equipment.weapon, ...inventory.map((item) => item?.id)]);
    for (const weapon of new Set(NYLOCAS_CALLS[role].map((call) => call.weapon))) {
      expect(carried.has(NYLOCAS_WEAPONS[weapon].itemId), weapon).toBe(true);
    }
  });

  it('gives the mage the runes for Ice Barrage', () => {
    const { equipment, inventory, supplies } = presets.mage;
    const ctx = { equipment, inventory, runePouch: supplies?.runePouch ?? null };
    expect(supplies).toMatchObject({ spellbook: 'ancient', selectedSpell: 'Ice Barrage' });
    for (const rune of [RUNE.blood, RUNE.death, RUNE.water]) expect(hasRune(rune, ctx)).toBe(true);
  });

  it("loads in what Menace's pictures wear", () => {
    const worn = (set: (typeof SETS)[number]) => presets[set].equipment;
    for (const set of ['melee', 'range', 'meleeTorva'] as const) {
      expect(worn(set)).toMatchObject({ weapon: 26374, shield: 25818 });
    }
    expect(worn('mage')).toMatchObject({ weapon: 27624, shield: 27251 });
    expect(worn('meleeTorva')).toMatchObject({ head: 28254, body: 27238, legs: 27241 });
    for (const set of NYLOCAS_ROLES) expect(worn(set)).toMatchObject({ head: 11664, body: 13072, legs: 13073 });
  });

  it('has the ranger in the Lightbearer from the start, with the melee set for the 12 west doubles', () => {
    const { equipment, inventory } = presets.range;
    expect(equipment.ring).toBe(25975);
    const carried = inventory.map((item) => item?.id);
    expect(carried).toEqual(expect.arrayContaining([22325, 28254, 30753, 30756, 21295, 29801, 22981]));
  });

  it.each(SETS)('%s has one slot free, for a two-handed weapon over the worn off-hand', (role) => {
    expect(presets[role].equipment.shield).toBeDefined();
    expect(presets[role].inventory.filter((item) => item === null)).toHaveLength(1);
  });

  it.each(['melee', 'range', 'meleeTorva'] as const)('%s can cast the Lunar spells and what they swap for', (role) => {
    const { equipment, inventory, supplies } = presets[role];
    const ctx = { equipment, inventory, runePouch: supplies?.runePouch ?? null, magicLevel: 99 };
    expect(supplies?.spellbook).toBe('lunar');
    for (const spell of [
      VENGEANCE_SPELL,
      VENGEANCE_OTHER_SPELL,
      SPELLBOOK_SWAP_SPELL,
      DEATH_CHARGE_SPELL,
      NYLOCAS_THRALL,
    ]) {
      expect(canCastSpell(spell, ctx), spell).toBe(true);
    }
  });
});
