import { describe, expect, it } from 'vitest';
import type { NylocasStyle } from '../../../npcs/nylocas/constants';
import { NYLOCAS_WEAPONS } from '../arsenal';
import { NYLOCAS_CALLS } from '../calls';
import { NYLOCAS_ROLES, type NylocasRole } from '../controls';
import { areaTargets, type PlannedNylo, planHits, willExpire } from '../planner';
import { NYLOCAS_WAVES } from '../waves';

const nylo = (id: string, styles: readonly NylocasStyle[], rest: Partial<PlannedNylo> = {}): PlannedNylo => ({
  id,
  wave: 40,
  lane: 'east',
  size: 1,
  split: true,
  styles,
  aggressive: false,
  age: 10,
  hp: 8,
  position: [34, 25],
  ...rest,
});

const plan = (
  nylos: readonly PlannedNylo[],
  role: NylocasRole = 'melee',
  rest: { cooldown?: number; taken?: string[]; wave?: number } = {},
) =>
  planHits(
    { role, tile: [32, 25], cooldown: rest.cooldown ?? 0, spent: new Map(), locked: new Set(), keep: null },
    { nylos, taken: new Set(rest.taken), wave: rest.wave ?? 10 },
  );

describe("the method's calls", () => {
  it.each(NYLOCAS_ROLES)('%s: each names a Nylocas that spawns, in a weapon of a style it has', (role) => {
    for (const { wave, lane, size, weapon } of NYLOCAS_CALLS[role]) {
      const found = NYLOCAS_WAVES[wave - 1].filter((spawn) => spawn.lane === lane && spawn.size === size);
      const text = `${wave} ${lane} ${size === 2 ? 'big' : 'small'} ${weapon}`;
      expect(found.length, text).toBeGreaterThan(0);
      expect(
        found.some(({ styles }) => styles.includes(NYLOCAS_WEAPONS[weapon].style)),
        text,
      ).toBe(true);
    }
  });
});

describe('the plan', () => {
  it('uses a weapon of the style the target has when it is hit', () => {
    for (const style of ['melee', 'range', 'mage'] as const) {
      const { first } = plan([nylo('a', [style])]);
      expect(first && NYLOCAS_WEAPONS[first.weapon].style).toBe(style);
    }
  });

  it("puts the role's own call before spare hits", () => {
    const call = NYLOCAS_CALLS.melee.find(({ wave, size }) => wave === 6 && size === 2)!;
    const called = nylo('called', ['melee'], {
      wave: 6,
      lane: call.lane,
      size: 2,
      split: false,
      hp: 16,
      position: [33, 25],
    });
    expect(plan([nylo('spare', ['melee'], { position: [31, 25] }), called]).first).toMatchObject({
      targetId: 'called',
      weapon: call.weapon,
      call,
    });
  });

  it('waits out a flicker for the style it is called in', () => {
    const { first } = plan([nylo('flicker', ['mage', 'range', 'melee'], { age: 6, position: [33, 25] })]);
    expect(first).toMatchObject({ inTicks: 1 });
  });

  it('leaves what a teammate has, what is dead on arrival and what is about to go on its own', () => {
    expect(plan([nylo('mate', ['melee'])], 'melee', { taken: ['mate'] }).first).toBeNull();
    expect(plan([nylo('dead', ['melee'], { hp: 0 })]).first).toBeNull();
    expect(plan([nylo('old', ['melee'], { age: 47 })]).first).toBeNull();
  });

  it("hits a teammate's target twice rather than nothing once the room holds 24", () => {
    const shared = [nylo('mate', ['melee'])];
    expect(plan(shared, 'melee', { taken: ['mate'], wave: 19 }).first).toBeNull();
    expect(plan(shared, 'melee', { taken: ['mate'], wave: 20 }).first?.targetId).toBe('mate');
  });

  it('leaves the wave 28s and older to go on their own from wave 28', () => {
    const small = { age: 5, size: 1, split: false } as const;
    expect(willExpire({ ...small, wave: 28 }, 28)).toBe(true);
    expect(willExpire({ ...small, wave: 29 }, 29)).toBe(false);
    expect(willExpire({ ...small, wave: 26 }, 27)).toBe(false);
  });

  it('has the mage scythe 12 S big only with room for its splits', () => {
    const big = nylo('big', ['melee'], { wave: 12, lane: 'south', size: 2, split: false, hp: 16, position: [33, 25] });
    const smalls = (count: number) => Array.from({ length: count }, (_, at) => nylo(`s${at}`, ['mage'], { age: 47 }));
    expect(plan([big, ...smalls(5)]).first?.targetId).toBe('big');
    expect(plan([big, ...smalls(6)]).first).toBeNull();
  });

  it('holds 13 E big until 15 W has entered, and 14 E big until 13 E is gone', () => {
    const big = (wave: number, style: NylocasStyle, age: number) =>
      nylo('big', [style], { wave, size: 2, split: false, hp: 16, position: [34, 25], age });
    expect(plan([big(13, 'melee', 20)]).first?.inTicks).toBe(4);
    expect(plan([big(14, 'range', 12)], 'range').first?.inTicks).toBe(3);
  });

  it('counts the ticks until the weapon is ready', () => {
    expect(plan([nylo('a', ['melee'], { position: [33, 25] })], 'melee', { cooldown: 3 }).first?.inTicks).toBe(3);
  });
});

describe("an area weapon's targets", () => {
  it('scythes up to three smalls in the arc in front, and one big', () => {
    const row = [24, 25, 26, 27].map((y) => nylo(`y${y}`, ['melee'], { position: [33, y] }));
    expect(areaTargets('scythe', row[1], [32, 25], row).map(({ id }) => id)).toEqual(['y25', 'y24', 'y26']);
    const big = nylo('big', ['melee'], { size: 2, position: [33, 25] });
    expect(areaTargets('scythe', big, [32, 25], [big, ...row])).toEqual([big]);
  });

  it('takes one with the sulphur blades', () => {
    const pair = [24, 25].map((y) => nylo(`y${y}`, ['melee'], { position: [33, y] }));
    expect(areaTargets('sulphur', pair[1], [32, 25], pair)).toEqual([pair[1]]);
  });
});
