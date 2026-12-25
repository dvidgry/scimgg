import { describe, expect, it } from 'vitest';
import type { NylocasStyle } from '../../../npcs/nylocas/constants';
import type { Coordinate } from '../../../types/simulation';
import { NYLOCAS_WEAPONS } from '../arsenal';
import { NYLOCAS_CALLS } from '../calls';
import { NYLOCAS_ROLES, type NylocasRole } from '../controls';
import { areaTargets, comingWave, type PlannedNylo, planHits, willExpire } from '../planner';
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
  rest: {
    cooldown?: number;
    taken?: string[];
    wave?: number;
    tile?: Coordinate;
    spent?: ReadonlyMap<string, number>;
    specialEnergy?: number;
  } = {},
) =>
  planHits(
    {
      role,
      tile: rest.tile ?? [32, 25],
      cooldown: rest.cooldown ?? 0,
      spent: rest.spent ?? new Map(),
      locked: new Set(),
      keep: null,
      specialEnergy: rest.specialEnergy ?? 0,
    },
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

  it("hits 11 W big as often as Menace's count of wave 10 splits allows", () => {
    const big = nylo('big', ['mage'], { wave: 11, lane: 'west', size: 2, split: false, hp: 9, position: [27, 24] });
    const splits = (count: number) =>
      Array.from({ length: count }, (_, at) => nylo(`s${at}`, ['melee'], { wave: 10, position: [30, 22 + at] }));
    const target = (count: number, spent: number) =>
      plan([big, ...splits(count)], 'melee', { spent: new Map([['big', spent]]) }).first?.targetId === 'big';
    expect([0, 1].map((spent) => target(4, spent))).toEqual([true, false]);
    expect([1, 2].map((spent) => target(3, spent))).toEqual([true, false]);
    expect(target(2, 5)).toBe(true);
  });

  it("puts Dinh's special on 26 S big where it takes in four melees, and the scythe there otherwise", () => {
    const big = nylo('big', ['melee'], { wave: 26, lane: 'south', size: 2, split: false, hp: 16, position: [31, 22] });
    const near = (count: number, styles: readonly NylocasStyle[]) =>
      Array.from({ length: count }, (_, at) => nylo(`${styles}${at}`, styles, { wave: 27, position: [30 + at, 26] }));
    const first = (nylos: readonly PlannedNylo[], specialEnergy: number) =>
      plan([big, ...nylos], 'melee', { wave: 27, specialEnergy }).first;
    expect(first([...near(3, ['melee']), ...near(2, ['mage'])], 50)).toMatchObject({
      targetId: 'big',
      weapon: 'bulwark',
      npcIds: ['big', 'melee0', 'melee1', 'melee2'],
    });
    expect(first([...near(2, ['melee']), ...near(4, ['mage'])], 50)).toMatchObject({ weapon: 'scythe' });
    expect(first(near(3, ['melee']), 49)).toMatchObject({ weapon: 'scythe' });
  });

  it('has the ranger clean the room before 11 W big', () => {
    const big = nylo('big', ['mage'], { wave: 11, lane: 'west', size: 2, split: false, hp: 16, position: [27, 24] });
    const others = (count: number) =>
      Array.from({ length: count }, (_, at) => nylo(`s${at}`, ['range'], { position: [30, 20 + at] }));
    expect(plan([big, ...others(7)], 'range').first?.targetId).toBe('big');
    expect(plan([big, ...others(8)], 'range').first?.targetId).not.toBe('big');
  });

  it('takes a likely kill in another style over a poor one in its own from wave 20, and a big before a small', () => {
    // An Ayak kills the small mage outright; the scythed or sulphured big seldom dies at once.
    const small = nylo('small', ['mage'], { hp: 1 });
    const own = nylo('own', ['melee'], { hp: 40 });
    expect(plan([own, small], 'melee', { wave: 21 }).first?.targetId).toBe('small');
    expect(plan([own, small], 'melee', { wave: 15 }).first?.targetId).toBe('own');
    const big = nylo('big', ['melee'], { size: 2, hp: 16 });
    expect(plan([nylo('a', ['melee']), big], 'melee', { wave: 21 }).first?.targetId).toBe('big');
  });

  it('stands on the tile at the gate for 4 S big and 5 W big, and hits them the tick after they spawn', () => {
    const south = plan(comingWave(4, 3), 'melee', { wave: 3 }).first;
    expect(south).toMatchObject({ weapon: 'ayak', inTicks: 4, call: { wave: 4, size: 2 } });
    expect(south?.tile[1]).toBe(19);
    const west = plan(comingWave(5, 3), 'melee', { wave: 4 }).first;
    expect(west).toMatchObject({ weapon: 'bow', inTicks: 4, call: { wave: 5, size: 2 } });
    expect(west?.tile[0]).toBe(26);
  });

  it('starts nothing that would make a prefire late', () => {
    const aggressive = nylo('two', ['melee'], { wave: 2, lane: 'south', split: false, position: [28, 24], age: 12 });
    const near = { wave: 4, tile: [27, 24] as Coordinate };
    // The method has it hit straight after the bow, which it would hold up by 4 ticks if it went first.
    expect(plan([aggressive, ...comingWave(5, 1)], 'melee', near).first?.call?.wave).toBe(5);
    expect(plan([aggressive], 'melee', near).first?.targetId).toBe('two');
  });

  it('leaves the smalls on the north-east pillar that always expire', () => {
    const small = (wave: number, style: NylocasStyle) => nylo('small', [style], { wave, split: false });
    for (const [wave, style] of [
      [2, 'mage'],
      [3, 'melee'],
      [4, 'melee'],
    ] as const) {
      expect(plan([small(wave, style)]).first, `${wave} ${style}`).toBeNull();
    }
    expect(plan([small(10, 'melee')]).first).not.toBeNull();
  });

  it("leaves a teammate's call to them for its first ticks, then helps", () => {
    // 9 E small is the mage's.
    const theirs = (age: number) => nylo('nine', ['mage'], { wave: 9, split: false, position: [36, 25], age });
    expect(plan([theirs(5)]).first).toBeNull();
    expect(plan([theirs(6)]).first?.targetId).toBe('nine');
  });

  it('counts down to the hit after no sooner than it can be made', () => {
    const { first, next } = plan([
      nylo('called', ['melee'], { wave: 7, split: false, position: [33, 25] }),
      nylo('after', ['melee'], { wave: 8, lane: 'south', split: false, position: [31, 25] }),
    ]);
    expect(first?.inTicks).toBe(0);
    expect(next?.inTicks).toBe(NYLOCAS_WEAPONS[first!.weapon].speed);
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
