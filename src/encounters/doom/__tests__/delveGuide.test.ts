/**
 * The Delve 8 Guide, played by someone who knows only its cues, and by someone who also gets clicks wrong. Every run
 * is seeded, so a failure names a fight to replay.
 */
import { describe, expect, it, vi } from 'vitest';
import type { SimulationState } from '../../../types/simulation';
import { DOOM_BOSS_ID } from '../constants';
import { doomDelveInputs } from '../delveAutoplay';
import { type DelveCue, type DelveTarget, doomDelveCues } from '../delveGuide';
import { distanceToDoom } from '../delvePlanner';
import { DOOM_FIXTURE_ITEMS } from '../trace';
import { avoidable, type DelvePlayer, doomOf, newPlayer, play } from './delvePlayer';
import { restoreArenaAfterEach } from './doomTestKit';

vi.setConfig({ testTimeout: 60_000 });
restoreArenaAfterEach();

const keyOf = (target: DelveTarget): string => (target.kind === 'tile' ? String(target.tile) : target.npcId);

/** Makes the due click, with the weapon it is for, and nothing else. */
function follow(player: DelvePlayer, state: SimulationState, cue: DelveCue): void {
  const slot = state.inventory.findIndex((item) => item !== null && item.id === cue.weapon);
  if (cue.weapon !== undefined && slot !== -1) player.send({ type: 'equip', inventoryIndex: slot, itemId: cue.weapon });
  player.send({ type: 'click', target: cue.target });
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

describe('the cues', () => {
  type Fight = readonly { readonly state: SimulationState; readonly cues: readonly DelveCue[] }[];
  const fights = new Map<number, Fight>();
  /** Every state of one auto-mode fight, with its cues. */
  function fight(seed: number): Fight {
    const played = fights.get(seed);
    if (played) return played;
    const player = newPlayer(seed, false);
    const ticks: { state: SimulationState; cues: readonly DelveCue[] }[] = [];
    play(player, (state, cues) => {
      ticks.push({ state, cues });
      for (const input of doomDelveInputs(state)) player.send(input);
    });
    fights.set(seed, ticks);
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

  it('hold the punish until 2 ticks into the charge, or his next Rock Throw takes the prayer off the last orb', () => {
    let punishes = 0;
    for (const { state, cues } of [1, 2, 3].flatMap(fight)) {
      const { charge } = doomOf(state).state;
      if (cues[0]?.label !== 'Punish' || cues[0].target.kind !== 'npc' || charge?.kind !== 'melee') continue;
      expect(state.currentTick + cues[0].ticks + 1).toBeGreaterThanOrEqual(charge.startTick + 2);
      punishes++;
    }
    expect(punishes).toBeGreaterThan(0);
  });

  it('take both boulders before the punish', () => {
    let throws = 0;
    for (const { state, cues } of [1, 2, 3, 4, 5, 6].flatMap(fight)) {
      const { visuals, state: doom } = doomOf(state);
      const placed = [
        [22, 47],
        [28, 47],
      ].filter(([x, y]) =>
        [...visuals.rocks, ...visuals.debris.map(({ tile }) => tile)].some((at) => at[0] === x && at[1] === y),
      );
      const shatters = visuals.upcoming?.shatters ?? [];
      const [x] = state.npcs.find(({ id }) => id === DOOM_BOSS_ID)?.position ?? [0];
      // Only from the middle, where the circuit starts.
      if (doom.charge?.kind !== 'melee' || x !== 29 || placed.length > 0 || shatters.length !== 2) continue;
      throws++;
      const punish = cues.find(({ label, target }) => label === 'Punish' && target.kind === 'npc');
      if (punish) expect(state.currentTick + punish.ticks + 1).toBeGreaterThanOrEqual(shatters[1]);
    }
    expect(throws).toBeGreaterThan(0);
  });

  it('send nobody to B while he is out of bow range of it', () => {
    let far = 0;
    for (const { state } of [1, 2, 3, 4].flatMap(fight)) {
      const doom = doomOf(state);
      const { upcoming } = doom.visuals;
      if (doom.state.phase !== 'normal' || upcoming?.waves.length !== 0 || upcoming.shatters.length !== 2) continue;
      // The side box D3 sends him to: a run to D1 from there would end on the circuit too.
      const npcs = state.npcs.map((npc) =>
        npc.id === DOOM_BOSS_ID ? { ...npc, position: [20, 32] as [number, number] } : npc,
      );
      const visuals = { ...doom.visuals, rocks: [], debris: [] };
      const cues = doomDelveCues({ ...state, npcs, encounter: { ...doom, visuals } }) ?? [];
      for (const { label } of cues) expect(label).not.toMatch(/B1?$|^B1?:/);
      far++;
    }
    expect(far).toBeGreaterThan(3);
  });

  it('restart a charge with 9 ticks left before any larva', () => {
    let larvae = 0;
    for (const { state, cues } of [1, 2, 3].flatMap(fight)) {
      const doom = doomOf(state);
      const { charge } = doom.state;
      const [cue] = cues;
      if (cue?.target.kind !== 'npc' || cue.target.npcId === DOOM_BOSS_ID || charge?.kind !== 'shield') continue;
      const running = { ...charge, fireTick: state.currentTick + 1 + 9 };
      const encounter = { ...doom, state: { ...doom.state, charge: running } };
      const targets = (doomDelveCues({ ...state, encounter }) ?? []).map(({ target }) => target);
      for (const target of targets) if (target.kind === 'npc') expect(target.npcId).toBe(DOOM_BOSS_ID);
      larvae++;
    }
    expect(larvae).toBeGreaterThan(3);
  });

  it('ask for one tick of walking at a time while he runs, as he breaks the rocks it goes round', () => {
    let clicks = 0;
    for (const { state, cues } of [1, 2, 3, 4].flatMap(fight)) {
      const { eye, upcoming } = doomOf(state).visuals;
      const nextRunTick = upcoming?.nextRunTick ?? state.currentTick;
      const [cue] = cues;
      if (!eye || nextRunTick > state.currentTick + 1 || cue?.ticks !== 0 || cue.target.kind !== 'tile') continue;
      const [x, y] = cue.target.tile;
      const [px, py] = state.playerPosition;
      expect(Math.max(Math.abs(x - px), Math.abs(y - py))).toBeLessThanOrEqual(2);
      clicks++;
    }
    expect(clicks).toBeGreaterThan(3);
  });

  describe('beside him', () => {
    const fightOf = (state: SimulationState) => doomOf(state).state;
    /** The cue for a player he stands right beside, his next turn as given. */
    function besideHim(state: SimulationState, nextAttackTick: number): { cue: DelveCue | undefined; away: number } {
      const [x, y] = state.playerPosition;
      const corner: [number, number] = [x + 1, y - 2];
      const npcs = state.npcs.map((npc) =>
        npc.id === DOOM_BOSS_ID && npc.attackTimer
          ? { ...npc, position: corner, attackTimer: { ...npc.attackTimer, nextAttackTick } }
          : npc,
      );
      // Acid everywhere but beside him, so that only the tongue is worth stepping into it for.
      const acid: [number, number][] = [];
      for (let ax = 10; ax < 55; ax++)
        for (let ay = 10; ay < 60; ay++) if (distanceToDoom([ax, ay], corner) >= 2) acid.push([ax, ay]);
      const doom = doomOf(state);
      const encounter = { ...doom, visuals: { ...doom.visuals, acid } };
      const [cue] = doomDelveCues({ ...state, npcs, encounter }) ?? [];
      return { cue, away: cue?.target.kind === 'tile' ? distanceToDoom(cue.target.tile, corner) : 1 };
    }

    it('step out of his tongue before his turn', () => {
      const states = fight(1)
        .map(({ state }) => state)
        .filter(
          (state) => fightOf(state).stage === 'fight' && fightOf(state).phase === 'normal' && !fightOf(state).charge,
        )
        .filter((state) => doomOf(state).visuals.upcoming?.waves.length === 0);
      expect(states.length).toBeGreaterThan(10);
      for (const state of states.slice(0, 10)) {
        const { cue, away } = besideHim(state, state.currentTick + 2);
        expect(cue?.ticks).toBe(0);
        expect(away).toBeGreaterThanOrEqual(2);
      }
    });

    it('step out of it for the turn he takes on the tick after the last wave', () => {
      let volleys = 0;
      for (const { state } of [1, 2, 3, 4].flatMap(fight)) {
        const waves = doomOf(state).visuals.upcoming?.waves ?? [];
        if (waves.length !== 1 || waves[0] !== state.currentTick + 1) continue;
        // His own timer still names the turn he held back for the volley.
        const { cue, away } = besideHim(state, state.currentTick - 10);
        expect(cue?.ticks).toBe(0);
        expect(away).toBeGreaterThanOrEqual(2);
        volleys++;
      }
      expect(volleys).toBeGreaterThan(0);
    });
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
