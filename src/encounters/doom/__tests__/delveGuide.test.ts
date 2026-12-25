/**
 * The Delve 8 Guide, played: by a player who knows only its cues, by one who gets clicks wrong, and by its auto mode
 * on its own hitpoints and supplies to the kill. Every run is seeded, so a failure names a fight to replay.
 */
import { describe, expect, it, vi } from 'vitest';
import { type DoomSnapshot, isDoomSnapshot } from '../../../core/encounters/snapshot';
import { DOOM_VOLATILE_EARTH_NPC_ID } from '../../../npcs/doom/actors';
import { PrayerType, type SimulationState } from '../../../types/simulation';
import { tileKey } from '../arena';
import { DOOM_BOSS_ID } from '../constants';
import { doomDelveInputs } from '../delveAutoplay';
import { type DelveCue, type DelveTarget, doomDelveCues } from '../delveGuide';
import { DOOM_FIXTURE_ITEMS, startDoomRun } from '../trace';
import { type DelveHit, DelvePlayer } from './delvePlayer';
import { restoreArenaAfterEach } from './doomTestKit';

vi.setConfig({ testTimeout: 60_000 });
restoreArenaAfterEach();

const FIGHT_LIMIT = 500;
/** What the method promises never to take. Acid and a larva reaching him cost a few hitpoints and are not in it. */
const AVOIDABLE: ReadonlySet<string> = new Set([
  'DoomBeam',
  'DoomTrample',
  'DoomCarSlam',
  'DoomShockwave',
  'DoomRockfall',
  'DoomLarvaExplosion',
]);

const doomOf = (state: SimulationState): DoomSnapshot => {
  if (!isDoomSnapshot(state.encounter)) throw new TypeError('Not a Doom run');
  return state.encounter;
};
const keyOf = (target: DelveTarget): string => (target.kind === 'tile' ? String(target.tile) : target.npcId);
const avoidable = (hits: readonly DelveHit[]) => hits.filter(({ source }) => AVOIDABLE.has(source));

function newPlayer(seed: number, infiniteHealth: boolean): DelvePlayer {
  return new DelvePlayer(startDoomRun({ seed, mechanics: { infiniteHealth } }).engine);
}

/** Makes the due click, with the weapon it is for, and nothing else. */
function follow(player: DelvePlayer, state: SimulationState, cue: DelveCue): void {
  const slot = state.inventory.findIndex((item) => item !== null && item.id === cue.weapon);
  if (cue.weapon !== undefined && slot !== -1) player.send({ type: 'equip', inventoryIndex: slot, itemId: cue.weapon });
  player.send({ type: 'click', target: cue.target });
}

type OnTick = (state: SimulationState, cues: readonly DelveCue[]) => void;

/** Plays to the kill, one `turn` a tick; returns whether he died. */
function play(player: DelvePlayer, turn: OnTick): boolean {
  for (let count = 0; count < FIGHT_LIMIT; count++) {
    const { state } = player;
    const cues = doomDelveCues(state);
    if (!cues) return state.isAlive && doomOf(state).state.stage !== 'fight';
    turn(state, cues);
    if (!player.advance()) return false;
  }
  return false;
}

describe('a player who knows only the cues', () => {
  it.each([1, 2, 3, 4, 5, 6])('takes no avoidable hit in fight %i, and wins', (seed) => {
    const player = newPlayer(seed, true);
    const won = play(player, (state, [cue]) => {
      if (cue?.ticks === 0) follow(player, state, cue);
    });
    expect(won).toBe(true);
    expect(avoidable(player.hits)).toEqual([]);
  });

  it('finds the clicks due when the countdowns said', () => {
    let kept = 0;
    let broken = 0;
    for (const seed of [11, 12, 13, 14]) {
      const player = newPlayer(seed, true);
      const promised = new Map<number, string>();
      play(player, (state, [cue]) => {
        const promise = promised.get(state.currentTick);
        // A rock can shatter or an eye open in between, and then the plan must change.
        if (promise !== undefined) {
          if (cue?.ticks === 0 && keyOf(cue.target) === promise) kept++;
          else broken++;
        }
        if (!cue) return;
        if (cue.ticks > 0) promised.set(state.currentTick + cue.ticks, keyOf(cue.target));
        else follow(player, state, cue);
      });
    }
    expect(kept).toBeGreaterThan(20);
    expect(broken / (kept + broken)).toBeLessThan(0.15);
  });

  it('is brought back after wrong and missed clicks', () => {
    let hits = 0;
    let clicks = 0;
    for (const seed of [21, 22, 23, 24]) {
      const player = newPlayer(seed, true);
      let roll = seed * 7 + 1;
      const random = () => {
        roll = (roll * 16807) % 2147483647;
        return roll / 2147483647;
      };
      const stray = () => Math.floor(random() * 7) - 3;
      const won = play(player, (state, [cue]) => {
        if (cue?.ticks !== 0) return;
        clicks++;
        const luck = random();
        const [x, y] = state.playerPosition;
        if (luck < 0.08) player.send({ type: 'click', target: { kind: 'tile', tile: [x + stray(), y + stray()] } });
        else if (luck > 0.16) follow(player, state, cue);
      });
      expect(won, `fight ${seed}`).toBe(true);
      hits += avoidable(player.hits).length;
    }
    // About one click in six went wrong; hardly any of them may cost more than the click.
    expect(hits / clicks).toBeLessThan(0.02);
  });
});

describe('auto mode', () => {
  it.each([1, 2, 3, 4, 5, 6, 7, 8])('kills him in fight %i on its own hitpoints and supplies', (seed) => {
    const player = newPlayer(seed, false);
    const won = play(player, (state) => {
      for (const input of doomDelveInputs(state)) player.send(input);
    });
    expect(won).toBe(true);
    expect(avoidable(player.hits)).toEqual([]);
    // His orbs are all prayed against, and his tongue, which no prayer stops, is never in reach.
    expect(player.hits.filter(({ source, damage }) => source === 'DoomOfMokhaiotl' && damage > 0)).toEqual([]);
  });

  it('parks him on a rock for most of his slams', () => {
    let slams = 0;
    let parked = 0;
    for (const seed of [31, 32, 33, 34, 35]) {
      const player = newPlayer(seed, false);
      play(player, (state) => {
        const { visuals } = doomOf(state);
        if (visuals.upcoming?.slamTick === state.currentTick + 1) {
          slams++;
          const doom = state.npcs.find(({ id }) => id === DOOM_BOSS_ID);
          const [x, y] = doom?.position ?? [0, 0];
          if (visuals.rocks.some(([rx, ry]) => tileKey(rx, ry) === tileKey(x + 2, y + 2))) parked++;
        }
        for (const input of doomDelveInputs(state)) player.send(input);
      });
    }
    expect(slams).toBeGreaterThanOrEqual(15);
    expect(parked / slams).toBeGreaterThan(0.6);
  });

  it('sends nothing that would undo itself or be called off', () => {
    const player = newPlayer(3, false);
    play(player, (state) => {
      const inputs = doomDelveInputs(state);
      const types = inputs.map(({ type }) => type);
      for (const input of inputs) {
        if (input.type === 'protect') expect(input.prayer).not.toBe(state.activePrayer);
        if (input.type === 'boost') expect(state.boostPrayers).not.toContain(input.prayer);
        player.send(input);
      }
      // Eating, drinking and switching call the attack off, so the click comes after them.
      const click = types.indexOf('click');
      if (click !== -1) expect(click).toBe(types.length - 1);
      if (types.includes('equip')) expect(types).toContain('click');
      if (types.includes('use') && state.attackTarget !== null) expect(types).toContain('click');
    });
  });
});

describe('the cues', () => {
  /** Every state of one auto-mode fight, with its cues. */
  function fight(seed: number): { readonly state: SimulationState; readonly cues: readonly DelveCue[] }[] {
    const player = newPlayer(seed, false);
    const ticks: { state: SimulationState; cues: readonly DelveCue[] }[] = [];
    play(player, (state, cues) => {
      ticks.push({ state, cues });
      for (const input of doomDelveInputs(state)) player.send(input);
    });
    return ticks;
  }

  it('name the weapon for each target: melee for the charge, demonbane for the shield, its style for a larva', () => {
    const weapons = new Map<string, Set<number | undefined>>();
    for (const { cues } of [1, 2, 3].flatMap(fight))
      for (const { label, weapon, target } of cues)
        if (target.kind === 'npc') weapons.set(label, (weapons.get(label) ?? new Set()).add(weapon));
    expect(weapons.get('Punish')).toEqual(new Set([DOOM_FIXTURE_ITEMS.crystalHalberd]));
    expect(weapons.get('Break shield')).toEqual(new Set([DOOM_FIXTURE_ITEMS.scorchingBow]));
    expect(weapons.get('Range')).toEqual(new Set([DOOM_FIXTURE_ITEMS.scorchingBow]));
    expect(weapons.get('Magic')).toEqual(new Set([DOOM_FIXTURE_ITEMS.purgingStaff]));
    expect(weapons.get('Melee')).toEqual(new Set([DOOM_FIXTURE_ITEMS.emberlight]));
  });

  it('attack two earths at least a shield walk of 6 apart, the far one first', () => {
    let volleys = 0;
    for (const seed of [1, 2, 3, 4]) {
      const attacked = fight(seed)
        .map(({ state }) => doomOf(state).visuals.upcoming?.earthAttacked ?? [])
        .filter(({ length }) => length === 2);
      if (attacked.length === 0) continue;
      volleys++;
      const [[to, from]] = attacked;
      expect(Math.max(Math.abs(to[0] - from[0]), Math.abs(to[1] - from[1]))).toBeGreaterThanOrEqual(6);
    }
    expect(volleys).toBeGreaterThan(0);
  });

  it('say nothing without a bow, once he is dead, or before the published timings existed', () => {
    const ticks = fight(1);
    const { state } = ticks[Math.floor(ticks.length / 2)];
    expect(doomDelveCues(state)).not.toBeNull();
    expect(doomDelveCues({ ...state, isAlive: false })).toBeNull();
    expect(doomDelveCues({ ...state, introActive: true })).toBeNull();
    expect(
      doomDelveCues({
        ...state,
        playerEquipment: { ...state.playerEquipment, weapon: undefined },
        inventory: state.inventory.map(() => null),
      }),
    ).toBeNull();
    const { upcoming: _, ...visuals } = doomOf(state).visuals;
    expect(doomDelveCues({ ...state, encounter: { ...doomOf(state), visuals } })).toBeNull();
  });

  it('take the player off acid before he appears', () => {
    const player = newPlayer(1, true);
    const { state } = player;
    const doom = doomOf(state);
    const on = (acid: readonly [number, number][]) =>
      doomDelveCues({ ...state, encounter: { ...doom, visuals: { ...doom.visuals, acid } } });
    expect(on([])).toEqual([]);
    const [cue] = on([[state.playerPosition[0], state.playerPosition[1]]]) ?? [];
    expect(cue?.target.kind).toBe('tile');
    expect(cue?.ticks).toBe(0);
  });
});

describe('auto mode, tick by tick', () => {
  it('prays against the next orb to land, not the last thrown', () => {
    const player = newPlayer(1, true);
    const { state } = player;
    const doom = doomOf(state);
    const upcoming = doom.visuals.upcoming;
    if (!upcoming) throw new Error('No timings');
    const prayers = (orbs: { style: 'range' | 'magic' | 'melee'; tick: number }[]) =>
      doomDelveInputs({
        ...state,
        encounter: { ...doom, visuals: { ...doom.visuals, upcoming: { ...upcoming, orbs } } },
      }).flatMap((input) => (input.type === 'protect' ? [input.prayer] : []));
    const now = state.currentTick;
    expect(
      prayers([
        { style: 'magic', tick: now + 1 },
        { style: 'range', tick: now + 2 },
      ]),
    ).toEqual([PrayerType.ProtectMagic]);
    expect(prayers([{ style: 'melee', tick: now + 3 }])).toEqual([PrayerType.ProtectMelee]);
    expect(prayers([])).toEqual([]);
  });

  it('eats when low and restores prayer when it runs down', () => {
    const { state } = newPlayer(1, false);
    const used = (changed: Partial<SimulationState>) =>
      doomDelveInputs({ ...state, ...changed }).flatMap((input) =>
        input.type === 'use' ? [state.inventory[input.inventoryIndex]?.id] : [],
      );
    expect(used({ playerHP: 40 })).toEqual([DOOM_FIXTURE_ITEMS.anglerfish]);
    expect(used({ prayerState: { ...state.prayerState, points: 20 } })).toEqual([DOOM_FIXTURE_ITEMS.superRestore]);
    expect(used({})).toEqual([]);
  });
});

it('publishes the volatile earth it counts on', () => {
  // The guide reads the first wave from the volley; the earth itself says when it began.
  const player = newPlayer(2, false);
  let checked = 0;
  play(player, (state) => {
    const { upcoming } = doomOf(state).visuals;
    const earth = state.npcs.find(({ npcTypeId }) => npcTypeId === DOOM_VOLATILE_EARTH_NPC_ID);
    if (earth?.spawnTick !== undefined && upcoming?.waves.length === 5) {
      expect(upcoming.waves[0]).toBe(earth.spawnTick + 21);
      checked++;
    }
    for (const input of doomDelveInputs(state)) player.send(input);
  });
  expect(checked).toBeGreaterThan(0);
});
