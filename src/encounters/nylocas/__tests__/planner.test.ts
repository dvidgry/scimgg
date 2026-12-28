import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getArenaConfig, setArenaConfig } from '../../../core/constants';
import type { NylocasLane, NylocasStyle } from '../../../npcs/nylocas/constants';
import type { Coordinate } from '../../../types/simulation';
import { nylocasArena } from '../arena';
import { NYLOCAS_WEAPONS } from '../arsenal';
import { NYLOCAS_CALLS } from '../calls';
import { NYLOCAS_ROLES, type NylocasRole } from '../controls';
import type { NylocasGoal } from '../goals';
import {
  areaTargets,
  comingSplit,
  comingWave,
  footprintDistance,
  type PlannedNylo,
  planHits,
  positionIn,
  willExpire,
} from '../planner';
import { NYLOCAS_WAVES } from '../waves';
import { REPLAY_WALKS } from './replayWalks.fixture';

const outside = getArenaConfig();
beforeEach(() => setArenaConfig(nylocasArena()));
afterEach(() => setArenaConfig(outside, true));

const nylo = (id: string, styles: readonly NylocasStyle[], rest: Partial<PlannedNylo> = {}): PlannedNylo => ({
  id,
  wave: 40,
  lane: 'east',
  size: 1,
  split: true,
  styles,
  aggressive: false,
  pillar: null,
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
    stalls?: readonly number[];
    tick?: number;
    goal?: NylocasGoal;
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
    {
      nylos,
      taken: new Set(rest.taken),
      wave: rest.wave ?? 10,
      stalls: rest.stalls ?? [],
      tick: rest.tick ?? 0,
      goal: rest.goal ?? '255',
    },
  );

describe("the method's calls", () => {
  it.each(NYLOCAS_ROLES)('%s: each names a Nylocas that spawns, in a weapon of a style it has', (role) => {
    for (const { wave, lane, size, split, weapon } of NYLOCAS_CALLS[role]) {
      // Splits go by the wave after their big's, and are of any style.
      if (split) {
        expect(NYLOCAS_WAVES[wave - 2].some((spawn) => spawn.lane === lane && spawn.size === 2)).toBe(true);
        continue;
      }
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

  describe('beside a big that is about to split', () => {
    const splitting = [comingSplit({ id: 'big', lane: 'west', position: [26, 24] }, 11, 5)];

    it('has the melee wait in reach of the splits, ready as they can first be hit', () => {
      const { first } = plan(splitting, 'melee', { tile: [36, 24] });
      expect(first).toMatchObject({ ready: true, inTicks: 6, call: null });
      expect(footprintDistance({ position: [26, 24], size: 1 }, first?.tile ?? [0, 0])).toBe(1);
    });

    it('comes after anything there is to hit', () => {
      const { first } = plan([nylo('up', ['mage'], { position: [36, 24] }), ...splitting]);
      expect(first?.targetId).toBe('up');
      expect(first?.ready).toBeUndefined();
    });

    it('is left out where it would make a call late', () => {
      const big = nylo('big', ['melee'], { wave: 20, lane: 'east', size: 2, split: false, age: 4, position: [40, 24] });
      expect(plan([big, ...splitting], 'melee', { wave: 20, tile: [36, 24] }).first).toMatchObject({ targetId: 'big' });
    });

    it("counts for Dinh's special once it has dropped, and not before", () => {
      const big = nylo('big', ['melee'], {
        wave: 26,
        lane: 'south',
        size: 2,
        split: false,
        hp: 16,
        position: [31, 22],
      });
      const near = ['a', 'b'].map((id) => nylo(id, ['melee'], { wave: 27, position: [30, 24], age: 30 }));
      const weaponWith = (inTicks: number) =>
        plan(
          [{ ...big, age: 10 }, ...near, comingSplit({ id: 'other', lane: 'south', position: [33, 24] }, 27, inTicks)],
          'melee',
          {
            wave: 27,
            specialEnergy: 50,
          },
        ).first?.weapon;
      expect(weaponWith(0)).toBe('bulwark');
      expect(weaponWith(12)).toBe('scythe');
    });

    it('is not for the ranger and the mage, who hit from where they are', () => {
      expect(plan(splitting, 'range').first).toBeNull();
      expect(plan(splitting, 'mage').first).toBeNull();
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
    const at = (wave: number) => ({ wave, tick: 229, goal: '255', stalls: [] }) as const;
    expect(willExpire({ ...small, wave: 28 }, at(28))).toBe(true);
    expect(willExpire({ ...small, wave: 29 }, at(29))).toBe(false);
    expect(willExpire({ ...small, wave: 26 }, at(27))).toBe(false);
  });

  describe('the goal', () => {
    /** Wave 28 spawns on 224 with no stall, so its smalls go on 276. */
    const goneOn = (removal: number, goal: NylocasGoal, stalls: readonly number[] = []) =>
      willExpire({ age: 52 - (removal - 250), size: 1, split: false, wave: 28 }, { wave: 29, tick: 250, goal, stalls });

    it('leaves only what is gone in time for it: the wave 28s are for a 255, and not for a 252', () => {
      expect([goneOn(276, '255'), goneOn(276, '252'), goneOn(276, 'max')]).toEqual([true, false, false]);
      expect([goneOn(272, '252'), goneOn(272, 'max')]).toEqual([true, false]);
      expect(goneOn(268, 'max')).toBe(true);
    });

    it('drops to the next once the room has stalled too often for it', () => {
      expect([goneOn(272, 'max', [29]), goneOn(272, 'max', [29, 30])]).toEqual([false, true]);
      expect([goneOn(276, '252', [29, 30]), goneOn(276, '252', [29, 30, 30])]).toEqual([false, true]);
      expect(goneOn(276, 'max', [29, 30, 30])).toBe(true);
    });

    it('takes a wave 28 on a 252 only after what would stay longer', () => {
      const old = nylo('28', ['melee'], { wave: 28, split: false, age: 26, position: [33, 25] });
      const newer = nylo('30', ['melee'], { wave: 30, age: 10, position: [36, 25] });
      const on = (nylos: readonly PlannedNylo[], goal: NylocasGoal) =>
        plan(nylos, 'melee', { wave: 30, tick: 250, goal }).first?.targetId;
      expect(on([old, newer], '252')).toBe('30');
      expect(on([old], '252')).toBe('28');
    });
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

  it('stays on 11 W big until it is seen to die, however full the room and whatever a teammate has in the air', () => {
    const big = nylo('big', ['mage'], { wave: 11, lane: 'west', size: 2, split: false, position: [27, 24] });
    const splits = Array.from({ length: 4 }, (_, at) =>
      nylo(`s${at}`, ['melee'], { wave: 10, position: [30, 22 + at] }),
    );
    const target = (hp: number, seenHp: number) =>
      plan([{ ...big, hp, seenHp }, ...splits], 'melee', { spent: new Map([['big', 2]]) }).first?.targetId;
    expect(target(9, 9)).toBe('big');
    expect(target(-12, 9)).toBe('big');
    // Its own hit kills: the XP drop says so.
    expect(target(-12, -3)).not.toBe('big');
  });

  it('blowpipes an 18 big while 19 W is out of its mage style, and is back on it in time', () => {
    const nineteen = (age: number) =>
      nylo('19', ['mage', 'melee', 'mage'], {
        wave: 19,
        lane: 'west',
        size: 2,
        split: false,
        hp: 16,
        age,
        position: [17 + age, 24],
      });
    const eighteen = (age: number) =>
      nylo('18', ['range', 'mage', 'range'], {
        wave: 18,
        lane: 'south',
        size: 2,
        split: false,
        hp: 16,
        age,
        position: [28, 19],
      });
    const at = (age: number) => plan([nineteen(age), eighteen(age + 8)], 'melee', { wave: 19, tile: [27, 23] });
    expect(at(5)).toMatchObject({
      first: { targetId: '18', weapon: 'pipe', inTicks: 0 },
      next: { targetId: '19', weapon: 'ayak', inTicks: 2 },
    });
    expect(at(7).first).toMatchObject({ targetId: '19', weapon: 'ayak', inTicks: 0 });
    // Any sooner and its splits are up at the wave 20 check.
    expect(plan([eighteen(11)], 'melee', { wave: 19, tile: [27, 23] }).first).toMatchObject({
      weapon: 'pipe',
      inTicks: 2,
    });
  });

  it.each([
    'melee',
    'mage',
    'range',
  ] as const)('hits a %s split in the east on wave 23, and then helps with 23 E big', (style) => {
    const split = nylo('split', [style], { wave: 23, lane: 'east', age: 3, position: [36, 24] });
    const big = nylo('big', ['mage', 'range', 'melee'], {
      wave: 23,
      lane: 'east',
      size: 2,
      split: false,
      hp: 16,
      age: 1,
      position: [44, 24],
    });
    const up = [big, split];
    expect(plan(up, 'melee', { wave: 23, tile: [35, 24] }).first?.targetId).toBe('split');
    expect(plan([big], 'melee', { wave: 23, tile: [36, 24] }).first).toMatchObject({ targetId: 'big', weapon: 'ayak' });
  });

  it('cleans up melees first, from south to north, and the others where no melee is near', () => {
    const north = nylo('north', ['mage'], { position: [32, 28] });
    const south = nylo('south', ['melee'], { position: [32, 20] });
    const middle = nylo('middle', ['melee'], { position: [32, 27] });
    const cleanup = { wave: 31, tile: [32, 24] as Coordinate, cooldown: 1 };
    expect(plan([north, middle, south], 'melee', cleanup).first?.targetId).toBe('south');
    expect(plan([north, middle], 'melee', cleanup).first?.targetId).toBe('middle');
    expect(plan([north], 'melee', cleanup).first?.targetId).toBe('north');
    // The mage's order is its own: of two as good, it has no reason to go south.
    const low = nylo('low', ['mage'], { position: [32, 20] });
    expect(plan([north, low], 'mage', cleanup).first?.targetId).toBe('north');
    expect(plan([north, low], 'melee', cleanup).first?.targetId).toBe('low');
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

  describe("Dinh's special, by the rooms the guide has it for", () => {
    const some = (count: number, style: NylocasStyle, rest: Partial<PlannedNylo> = {}) =>
      Array.from({ length: count }, (_, at) => nylo(`${style}${at}`, [style], { position: [30 + at, 23], ...rest }));
    const bigOf = (wave: number, lane: NylocasLane, position: Coordinate, age = 11, rest: Partial<PlannedNylo> = {}) =>
      nylo(`${wave}`, ['melee'], { wave, lane, size: 2, split: false, hp: 16, position, age, ...rest });
    const hitIn = (nylos: readonly PlannedNylo[], wave: number, rest: Parameters<typeof plan>[2] = {}) =>
      plan(nylos, 'melee', { wave, specialEnergy: 100, tile: [30, 23], ...rest }).first;

    describe('12 S big during wave 13', () => {
      // As in the guide's picture: 12 S big on the south-west pillar, 13 E big just in at the east gate.
      const twelve = bigOf(12, 'south', [28, 19], 18);
      const thirteen = bigOf(13, 'east', [36, 24], 10);
      const full = [twelve, thirteen, ...some(3, 'melee', { wave: 13 }), ...some(2, 'mage', { wave: 13 })];

      it('takes four melees in a full room, and stands where 13 E big is out of it', () => {
        const hit = hitIn(full, 13);
        expect(hit).toMatchObject({ targetId: '12', weapon: 'bulwark' });
        expect(hit?.npcIds).toEqual(['12', 'melee0', 'melee1', 'melee2']);
        expect(footprintDistance(thirteen, hit!.tile)).toBeGreaterThan(5);
      });

      it('is not made where it would pop 13 E big too, on less than full energy, or before 13 is in', () => {
        const beside = full.map((one) => (one === thirteen ? { ...one, position: [31, 21] as Coordinate } : one));
        expect(hitIn(beside, 13)?.weapon).not.toBe('bulwark');
        expect(hitIn(full, 13, { specialEnergy: 99 })?.weapon).not.toBe('bulwark');
        expect(hitIn(full, 12)?.weapon).not.toBe('bulwark');
      });

      it('leaves the scythe an emptier room, and a full one with too few melees', () => {
        const emptier = [twelve, thirteen, ...some(3, 'melee', { wave: 13 }), ...some(1, 'mage', { wave: 13 })];
        expect(hitIn(emptier, 13)).toMatchObject({ targetId: '12', weapon: 'scythe' });
        const few = [twelve, thirteen, ...some(2, 'melee', { wave: 13 }), ...some(5, 'mage', { wave: 13 })];
        expect(hitIn(few, 13)?.weapon).not.toBe('bulwark');
      });
    });

    it('goes on 13 E big during wave 15 only with both splits of 12 S big melee', () => {
      const thirteen = bigOf(13, 'east', [32, 23], 24);
      const split = (id: string, style: NylocasStyle) =>
        nylo(id, [style], { wave: 14, lane: 'south', position: [31, 22] });
      expect(hitIn([thirteen, split('a', 'melee'), split('b', 'melee')], 15)).toMatchObject({
        targetId: '13',
        weapon: 'bulwark',
      });
      expect(hitIn([thirteen, split('a', 'melee'), split('b', 'mage'), ...some(2, 'melee')], 15)).toMatchObject({
        targetId: '13',
        weapon: 'scythe',
      });
    });

    it('goes on the 21 S doubles, a tick after they enter, only after a bad transition', () => {
      const doubles = [31, 32].map((x) =>
        nylo(`21-${x}`, ['melee'], { wave: 21, lane: 'south', split: false, position: [x, 18], age: 8 }),
      );
      const old = (count: number) => [...some(2, 'melee', { wave: 19 }), ...some(count - 2, 'mage', { wave: 20 })];
      const hit = hitIn([...doubles, ...old(9)], 21, { cooldown: 1 });
      expect(hit).toMatchObject({ weapon: 'bulwark', inTicks: 1 });
      expect(hitIn([...doubles, ...old(9)], 20, { cooldown: 1 })?.weapon).not.toBe('bulwark');
      expect(hitIn([...doubles, ...old(8)], 21, { cooldown: 1 })?.weapon).not.toBe('bulwark');
      const leftBig = nylo('left', ['range'], { wave: 18, size: 2, split: false, position: [28, 27], age: 45 });
      expect(hitIn([...doubles, ...old(4), leftBig], 21, { cooldown: 1 })?.weapon).toBe('bulwark');
    });

    it('is never for 25 W big, bad as the room may be: the 21s are about to expire', () => {
      const nylos = [bigOf(25, 'west', [29, 24]), ...some(3, 'melee'), bigOf(22, 'east', [34, 28], 20)];
      expect(hitIn(nylos, 25)).toMatchObject({ targetId: '25', weapon: 'scythe' });
    });

    it('waits for 26 S big to be 10 ticks old, so the 25 splits fill the time', () => {
      const nylos = [bigOf(26, 'south', [31, 22], 6), ...some(3, 'melee', { wave: 26 })];
      const { first, next } = plan(nylos, 'melee', { wave: 26, specialEnergy: 100, tile: [30, 23] });
      expect([first, next].find((hit) => hit?.weapon === 'bulwark')).toMatchObject({ targetId: '26', inTicks: 4 });
    });

    it('goes on 29 S big on the pace of a 252 only: with nothing up to 29 stalled', () => {
      const nylos = [bigOf(29, 'south', [31, 22]), ...some(3, 'melee', { wave: 29 })];
      expect(hitIn(nylos, 29, { stalls: [30, 30] })).toMatchObject({ targetId: '29', weapon: 'bulwark' });
      expect(hitIn(nylos, 29, { stalls: [29] })).toMatchObject({ targetId: '29', weapon: 'scythe' });
      // Played for a 252, one stall leaves it on.
      expect(hitIn(nylos, 29, { stalls: [29], goal: '252' })).toMatchObject({ targetId: '29', weapon: 'bulwark' });
      expect(hitIn(nylos, 29, { stalls: [29, 29, 29], goal: '252' })).toMatchObject({ weapon: 'scythe' });
    });
  });

  it('has the ranger clean the room before 11 W big', () => {
    const big = nylo('big', ['mage'], { wave: 11, lane: 'west', size: 2, split: false, hp: 16, position: [27, 24] });
    const others = (count: number) =>
      Array.from({ length: count }, (_, at) => nylo(`s${at}`, ['range'], { position: [30, 20 + at] }));
    expect(plan([big, ...others(3)], 'range').first?.targetId).toBe('big');
    expect(plan([big, ...others(4)], 'range').first?.targetId).not.toBe('big');
  });

  describe("the ranger's own notes", () => {
    /** Those of `wave`, `age` ticks after it spawned. */
    const spawned = (wave: number, age: number): PlannedNylo[] =>
      comingWave(wave, 0).map((one) => ({ ...one, age, position: positionIn(one, age) }));
    const inLane = (nylos: readonly PlannedNylo[], lane: NylocasLane, size: 1 | 2) =>
      nylos.filter((one) => one.lane === lane && one.size === size);

    it('chins 9 W big the first tick from a tile off the gate, then blowpipes it, and goes to 8 E small if it died', () => {
      const chin = plan(comingWave(9, 2), 'range', { wave: 8 }).first;
      expect(chin).toMatchObject({ weapon: 'chin', inTicks: 3, call: { wave: 9, size: 2 } });
      expect(chin?.tile[0]).toBe(27);
      const [big] = inLane(spawned(9, 4), 'west', 2);
      const eight = inLane(spawned(8, 8), 'east', 1);
      const planWith = (hp: number) =>
        plan([{ ...big, hp }, ...eight], 'range', { wave: 9, tile: [27, 24], spent: new Map([[big.id, 1]]) }).first;
      expect(planWith(5)).toMatchObject({ targetId: big.id, weapon: 'pipe' });
      expect(planWith(0)).toMatchObject({ targetId: eight[0].id, weapon: 'pipe' });
    });

    it('waits in the east for 15 E small in its lane, and has 14 E big after it', () => {
      const [big] = inLane(spawned(14, 11), 'east', 2);
      const { first, next } = plan([big, ...spawned(15, 3)], 'range', { wave: 15, tile: [34, 24] });
      expect(first).toMatchObject({ weapon: 'pipe', call: { wave: 15, lane: 'east' } });
      expect(first?.inTicks).toBeLessThanOrEqual(1);
      expect(next).toMatchObject({ targetId: big.id, weapon: 'pipe' });
    });

    it('has the Ayak on 19 S big 2 ticks after it spawns, with the mage on 19 E first', () => {
      const nineteens = spawned(19, 0);
      expect(plan(nineteens, 'range', { wave: 19, tile: [31, 20] }).first).toMatchObject({
        inTicks: 2,
        weapon: 'ayak',
        call: { lane: 'south' },
      });
      expect(plan(nineteens, 'mage', { wave: 19, tile: [32, 20] }).first?.call?.lane).toBe('east');
    });

    it('blowpipes the 18 bigs with the aggressive one last, near as it may be', () => {
      const eighteens = spawned(18, 14);
      const west = inLane(eighteens, 'west', 2)[0];
      expect(west.aggressive).toBe(true);
      const { first } = plan(eighteens, 'range', { wave: 19, tile: [30, 24] });
      expect(first?.weapon).toBe('pipe');
      expect(first?.targetId).not.toBe(west.id);
      expect(plan([west], 'range', { wave: 19, tile: [30, 24] }).first?.inTicks).toBe(2);
    });

    it('has the claw special on 20 W big as it comes in, not the bow while it is ranged, and the Scythe without the energy', () => {
      const hit = (specialEnergy: number) => plan(comingWave(20, 0), 'range', { wave: 19, specialEnergy }).first;
      expect(hit(50)).toMatchObject({ weapon: 'clawSpec', inTicks: 7, call: { lane: 'west' } });
      expect(hit(49)).toMatchObject({ weapon: 'scythe', inTicks: 7 });
    });

    it('blowpipes 22 W big ranged and scythes it once melee, in time for the bow on 23 S big', () => {
      const at = (age: number, rest: Parameters<typeof plan>[2]) => {
        const big = inLane(spawned(22, age), 'west', 2);
        return plan([...big, ...comingWave(23, 12 - age)], 'range', { wave: 22, tile: [26, 24], ...rest }).first;
      };
      const spent = new Map([[inLane(spawned(22, 5), 'west', 2)[0].id, 1]]);
      expect(at(3, {})).toMatchObject({ weapon: 'pipe', inTicks: 2 });
      expect(at(6, { spent, cooldown: 1 })).toMatchObject({ weapon: 'scythe', inTicks: 1 });
      // From here on any swing would have the bow late.
      expect(at(10, { spent })).toMatchObject({ weapon: 'bow', inTicks: 3, call: { wave: 23, lane: 'south' } });
    });

    it('bows 25 S big the first tick with room for its splits, whether or not the 25s are in yet, else waits to blowpipe it', () => {
      const weapon = (others: number, wave: readonly PlannedNylo[]) => {
        // Out of reach and about to go: nothing to fill on.
        const old = Array.from({ length: others }, (_, at) => nylo(`o${at}`, ['mage'], { age: 50 }));
        const { first, next } = plan([...old, ...inLane(wave, 'south', 2)], 'range', { wave: 24, tile: [31, 20] });
        return [first, next].find((hit) => hit?.call?.wave === 25)?.weapon;
      };
      for (const wave of [comingWave(25, 1), spawned(25, 0), spawned(25, 1)]) {
        expect(weapon(17, wave)).toBe('bow');
        expect(weapon(18, wave)).toBe('pipe');
      }
    });

    it('leaves a prefire as it was when its own wave comes in', () => {
      const old = Array.from({ length: 17 }, (_, at) => nylo(`o${at}`, ['mage'], { age: 50 }));
      const planned = plan([...old, ...spawned(25, 1)], 'range', { wave: 25, tile: [31, 20] }).first;
      expect(planned).toMatchObject({ weapon: 'bow', inTicks: 0 });
    });

    it('blowpipes 27 S big', () => {
      expect(plan(inLane(spawned(27, 8), 'south', 2), 'range', { wave: 27 }).first?.weapon).toBe('pipe');
    });

    it('takes both 29 W flickers with a blowpipe from a tile off the gate, then chins 30 S, then has 30 W big', () => {
      const nineAt = (age: number) => inLane(spawned(29, age), 'west', 1);
      // The first is ranged at once, but a chinchompa on it from afar is not the call.
      const first = plan(nineAt(2), 'range', { wave: 29 }).first;
      expect(first).toMatchObject({ weapon: 'pipe', inTicks: 3, call: { wave: 29 } });
      expect(first?.tile[0]).toBe(27);
      const other = nineAt(7).filter(({ id }) => id !== first?.targetId);
      expect(plan(other, 'range', { wave: 30, tile: [27, 24] }).first).toMatchObject({ weapon: 'pipe', inTicks: 0 });

      const thirty = spawned(30, 4);
      const { first: chin, next } = plan(thirty, 'range', { wave: 30, tile: [28, 24] });
      const [east] = inLane(thirty, 'south', 1);
      expect(east.position[0]).toBe(32);
      expect(chin).toMatchObject({ weapon: 'chin', inTicks: 1, targetId: east.id });
      expect(chin?.npcIds).toHaveLength(2);
      expect(next).toMatchObject({ weapon: 'pipe', call: { wave: 30, lane: 'west', size: 2 } });
    });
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

  it('shoots down a lane only from in front of its gate, however near the attacker is', () => {
    const inLane = nylo('lane', ['mage'], { lane: 'west', split: false, position: [21, 24], age: 4 });
    const { first } = plan([inLane], 'mage', { tile: [26, 22] });
    expect(first).toMatchObject({ targetId: 'lane', inTicks: 0 });
    expect([24, 25]).toContain(first?.tile[1]);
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
  describe('the tile for a scythe on doubles', () => {
    interface Pair {
      readonly wave: number;
      readonly lane: NylocasLane;
      /** Where they are on their last tick side by side. */
      readonly at: readonly Coordinate[];
      readonly age: number;
      /** In reach of one of them only. */
      readonly beside: Coordinate;
      readonly square: (tile: Coordinate) => boolean;
    }
    const pairs: Record<string, Pair> = {
      '12 east': {
        wave: 12,
        lane: 'east',
        age: 9,
        at: [
          [37, 25],
          [37, 24],
        ],
        beside: [37, 26],
        square: ([x]) => x === 36,
      },
      '12 west': {
        wave: 12,
        lane: 'west',
        age: 9,
        at: [
          [26, 24],
          [26, 25],
        ],
        beside: [26, 23],
        square: ([x]) => x === 27,
      },
      '21 south': {
        wave: 21,
        lane: 'south',
        age: 10,
        at: [
          [32, 19],
          [31, 19],
        ],
        beside: [33, 19],
        square: ([, y]) => y === 20,
      },
    };
    const pairOf = ({ wave, lane, at }: Pair, age: number) =>
      at.map((position, slot) => nylo(`${slot}`, ['melee'], { wave, lane, split: false, age, position }));

    it.each(Object.keys(pairs))('%s: square to the gate, for both, though one is in reach', (key) => {
      const pair = pairs[key];
      const { first } = plan(pairOf(pair, pair.age), pair.lane === 'west' ? 'range' : 'melee', {
        wave: pair.wave,
        tile: pair.beside,
      });
      expect(first).toMatchObject({ weapon: 'scythe', inTicks: 0 });
      expect([...first!.npcIds].sort()).toEqual(['0', '1']);
      expect(pair.square(first!.tile)).toBe(true);
    });

    it('starts no spare hit that would bring it there after they part', () => {
      // Eight tiles off, it is there as they step onto the floor. A Sulphur hit first would make it a tick later.
      const pair = (age: number) =>
        pairOf(pairs['21 south'], age).map((one) => ({ ...one, position: [one.position[0], 9 + age] as Coordinate }));
      const spare = nylo('spare', ['melee'], { position: [29, 27], wave: 21 });
      const first = (age: number) => plan([...pair(age), spare], 'melee', { wave: 21, tile: [29, 28] }).first;
      expect(first(7)).toMatchObject({ weapon: 'scythe', inTicks: 3 });
      expect(first(6)).toMatchObject({ targetId: 'spare' });
    });

    it('is a spare hit once they are apart, not a call', () => {
      const apart = pairOf(pairs['21 south'], 13).map((one, slot) => ({
        ...one,
        position: slot ? one.position : ([35, 21] as Coordinate),
      }));
      const { first } = plan(apart, 'melee', { wave: 21, tile: [32, 22] });
      expect(first?.npcIds).toHaveLength(1);
      expect(first?.call).toBeNull();
    });

    it('is over for 12 E once they part, and the one that lived is for the Sulphur blades', () => {
      const lived = nylo('lived', ['melee'], { wave: 12, lane: 'east', split: false, position: [36, 24], age: 10 });
      expect(plan([lived], 'melee', { wave: 12, tile: [34, 24] }).first).toMatchObject({
        call: { weapon: 'sulphur' },
      });
    });

    describe('from the 21 to the 22 S doubles', () => {
      const south = (id: string, wave: number, styles: readonly NylocasStyle[], x: number, age: number) =>
        nylo(id, styles, { wave, lane: 'south', split: false, age, position: [x, Math.min(9 + age, 19)] });
      const twentyTwo = (age: number) => [
        south('east', 22, ['range', 'mage', 'melee'], 32, age),
        south('west', 22, ['mage', 'range', 'melee'], 31, age),
      ];
      const hitOn = (
        age: number,
        cooldown: number,
        rest: Parameters<typeof plan>[2] = {},
        others: PlannedNylo[] = [],
      ) => plan([...twentyTwo(age), ...others], 'melee', { wave: 22, tile: [31, 20], cooldown, ...rest });

      it('has the west one blown while it is ranged, when the 21s were swung at on the gate', () => {
        expect(hitOn(2, 4).first).toMatchObject({ targetId: 'west', inTicks: 4, call: { weapon: 'pipe' } });
        // One that lived through it does not make them a pair to scythe again: that would cost the 23 E prefire.
        const lived = hitOn(8, 0, { spent: new Map([['west', 1]]) });
        expect(lived.first).toMatchObject({ weapon: 'sulphur' });
      });

      it('has the 21s swung at the first tick they can be, with no hit started that would make it later', () => {
        const pair = (age: number) => [
          south('a', 21, ['melee'], 32, age),
          south('b', 21, ['melee'], 31, age),
          nylo('spare', ['melee'], { position: [30, 21], wave: 20 }),
        ];
        const at = (age: number, cooldown: number) =>
          plan(pair(age), 'melee', { wave: 21, tile: [31, 20], cooldown }).first;
        // Four ticks before it there is time for the sulphur blades, three before there is not.
        expect(at(5, 0)).toMatchObject({ targetId: 'spare', weapon: 'sulphur' });
        expect(at(6, 0)).toMatchObject({ weapon: 'scythe', inTicks: 3, npcIds: ['a', 'b'] });
        expect(at(9, 1)).toMatchObject({ weapon: 'scythe', inTicks: 1, npcIds: ['a', 'b'] });
      });

      it('has another melee sulphured instead of the west one blown, and then both scythed', () => {
        const spare = (over: Partial<PlannedNylo> = {}) =>
          nylo('spare', ['melee'], { position: [34, 20], wave: 20, age: 22, ...over });
        const first = (one: PlannedNylo) => hitOn(6, 0, {}, [one]).first;
        expect(first(spare())).toMatchObject({ targetId: 'spare', weapon: 'sulphur' });
        // One about to go on its own is no fill, nor is another style.
        expect(first(spare({ age: 46 }))).toMatchObject({ targetId: 'west', weapon: 'pipe' });
        expect(first(spare({ styles: ['mage'] }))).toMatchObject({ targetId: 'west', weapon: 'pipe' });
        // After it the Scythe is ready on their last tick together.
        expect(hitOn(6, 4, {}, [spare()]).first).toMatchObject({
          weapon: 'scythe',
          inTicks: 4,
          npcIds: ['east', 'west'],
        });
      });

      it('has both scythed when the Scythe is ready a tick too late for that', () => {
        const { first } = hitOn(2, 5);
        expect(first).toMatchObject({ weapon: 'scythe' });
        expect(first?.npcIds).toHaveLength(2);
      });

      it('fits an Ayak hit in between, but no hit that ends after their last tick together', () => {
        const spare = (style: NylocasStyle) => nylo('spare', [style], { position: [30, 21], wave: 21 });
        expect(hitOn(7, 0, {}, [spare('mage')]).first).toMatchObject({ targetId: 'spare', weapon: 'ayak' });
        expect(hitOn(7, 0, {}, [spare('melee')]).first).toMatchObject({ weapon: 'scythe', npcIds: ['east', 'west'] });
      });

      it('starts nothing when the run there already takes until their last tick together', () => {
        const spare = nylo('spare', ['mage'], { position: [30, 25], wave: 21 });
        const { first } = hitOn(8, 0, { tile: [31, 25] }, [spare]);
        expect(first).toMatchObject({ weapon: 'scythe', inTicks: 2, npcIds: ['east', 'west'] });
      });

      it('has them scythed from one tile in on their last tick together, and not as a pair after it', () => {
        const both = hitOn(9, 1).first;
        expect(both).toMatchObject({ inTicks: 1, call: { weapon: 'scythe' }, npcIds: ['east', 'west'] });
        expect(both?.tile[1]).toBe(20);
        expect(hitOn(10, 1).first?.call?.weapon).not.toBe('scythe');
      });

      it('has the east one sulphured after the blowpipe, with no spare hit between: 23 E is next', () => {
        const spare = nylo('spare', ['range'], { position: [30, 21], wave: 21 });
        const [east] = twentyTwo(8);
        const { first } = plan([east, spare], 'melee', { wave: 22, tile: [32, 21], cooldown: 0 });
        expect(first).toMatchObject({ targetId: 'east', weapon: 'sulphur' });
      });
    });

    it("is never one of its target's own", () => {
      const under = nylo('under', ['melee'], { position: [32, 25] });
      const { first } = plan([under], 'melee');
      expect(footprintDistance(under, first!.tile)).toBe(1);
    });
  });

  it.each([12, 15])('has the %i S big go to the south-west pillar', (wave) => {
    const big = comingWave(wave, 0).filter(({ lane, size }) => lane === 'south' && size === 2);
    expect(big.map(({ pillar }) => pillar)).toEqual(['southWest']);
  });

  it('is reckoned where they will be: down the lane, then each to the pillar on its own side', () => {
    const coming = comingWave(22, 0).filter(({ lane }) => lane === 'south');
    const at = (ticks: number) => coming.map((one) => positionIn(one, ticks));
    expect(at(10)).toEqual([
      [32, 19],
      [31, 19],
    ]);
    expect(at(12)).toEqual([
      [34, 19],
      [29, 19],
    ]);
  });

  it.each(REPLAY_WALKS)('is reckoned where wave $wave $lane $slot stood in room $room', ({ wave, lane, slot, at }) => {
    const nylo = comingWave(wave, 0).find((one) => one.lane === lane && one.id.includes(`${lane}-${slot}`))!;
    expect(Object.keys(at).map((age) => positionIn(nylo, Number(age)))).toEqual(Object.values(at));
  });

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
