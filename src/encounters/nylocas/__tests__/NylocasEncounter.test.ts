import { describe, expect, it } from 'vitest';
import { SimulationEngine } from '../../../core/SimulationEngine';
import type { WorldState } from '../../../core/WorldState';
import { EXPLOSION_AGE, NYLOCAS_STYLES, type NylocasLane } from '../../../npcs/nylocas/constants';
import { createNylo, type NyloActor, nyloAge, nyloDefinition, nyloStyleAtAge } from '../../../npcs/nylocas/nylo';
import type { MechanicsConfig } from '../../../types/simulation';
import { encounterModuleForKind } from '../../modules';
import { botDefinition, botId } from '../bots';
import { isRoomFloor, NYLOCAS_KIND } from '../constants';
import { NYLOCAS_BOTS_KEY, NYLOCAS_ROLE_KEY, NYLOCAS_START_WAVE_KEY } from '../controls';
import { NylocasEncounter } from '../NylocasEncounter';
import { comingWave, positionIn } from '../planner';
import type { NylocasPublicState } from '../snapshot';
import { FIRST_WAVE_TICK, LAST_WAVE, NYLOCAS_WAVES, roomTime } from '../waves';
import { REPLAY_WALKS } from './replayWalks.fixture';

function openRoom(mechanics: Partial<MechanicsConfig> = {}, seed = 1, everyRole = false) {
  const setup = { infiniteHealth: true, ...mechanics };
  const encounter = new NylocasEncounter({ botsPlayEveryRole: everyRole }, seed);
  encounter.configureRunStart(setup);
  const engine = new SimulationEngine({ encounter, startPos: [32, 25], combatSeed: seed, mechanics: setup });
  const world = Reflect.get(engine, 'worldState') as WorldState;
  return {
    engine,
    world,
    nylos: () => world.getNpcs().filter((npc): npc is NyloActor => nyloDefinition.isActor(npc)),
    room(): NylocasPublicState {
      const { encounter: shown } = engine.getState();
      if (shown.kind !== NYLOCAS_KIND) throw new Error('expected the Nylocas');
      return shown.state;
    },
    run(ticks: number) {
      for (let tick = 0; tick < ticks; tick++) engine.advanceTick([32, 25]);
    },
  };
}

const ALONE = { [NYLOCAS_BOTS_KEY]: false };

const FLOOR_AGE = 9;

/** The room opened on `wave`, run to its spawn, with that wave's Nylocas in the order the chart lists them. */
function openOnWave(wave: number) {
  const opened = openRoom({ ...ALONE, [NYLOCAS_START_WAVE_KEY]: `${wave}` });
  opened.run(FIRST_WAVE_TICK);
  const spawned = opened.nylos();
  expect(spawned).toHaveLength(NYLOCAS_WAVES[wave - 1].length);
  const find = (lane: NylocasLane, slot: 0 | 1) =>
    spawned[NYLOCAS_WAVES[wave - 1].findIndex((nylo) => nylo.lane === lane && nylo.slot === slot)];
  return { ...opened, spawned, find };
}

/** A Nylocas of one style beside the player's start, in an empty room. */
function besidePlayer(styles = [NYLOCAS_STYLES[0]], size: 1 | 2 = 1) {
  const opened = openRoom(ALONE);
  opened.run(1);
  const nylo = createNylo({
    id: 'target',
    position: [33, 25],
    size,
    spawnTick: opened.engine.currentTick,
    state: { wave: 1, lane: 'east', split: false, styles, aggressive: false, pillar: 'northEast' },
  });
  opened.world.registerNpc(nylo);
  return { ...opened, nylo };
}

/** What the victory screen shows large. */
const victoryResult = ({ engine }: ReturnType<typeof openRoom>) =>
  encounterModuleForKind(NYLOCAS_KIND)!.descriptor.victory!.highlight!(engine.getState().encounter);

describe('the Nylocas room', () => {
  it('gives the bots the two roles the player did not pick, and none when they are off', () => {
    for (const [role, others] of [
      ['melee', ['range', 'mage']],
      ['range', ['melee', 'mage']],
      ['mage', ['melee', 'range']],
    ] as const) {
      const opened = openRoom({ [NYLOCAS_ROLE_KEY]: role });
      opened.run(2);
      expect(opened.room().bots.map((bot) => bot.role)).toEqual(others);
    }
    const alone = openRoom(ALONE);
    alone.run(2);
    expect(alone.room().bots).toEqual([]);
    expect(alone.world.getOwnedNpcs().filter((npc) => botDefinition.isActor(npc))).toEqual([]);
  });

  it('keeps the bots on the floor, hidden from the player and out of the count', () => {
    const opened = openRoom();
    for (let tick = 0; tick < 120; tick++) {
      opened.run(1);
      const { bots, alive } = opened.room();
      for (const { tile, path } of bots) {
        expect(isRoomFloor(tile), `${tile}`).toBe(true);
        expect(path.length).toBeLessThanOrEqual(2);
      }
      expect(alive).toBe(opened.nylos().length);
    }
    expect(opened.engine.getState().npcs.some(({ id, hidden }) => id.startsWith('nylocas-bot-') && !hidden)).toBe(
      false,
    );
  });

  it('starts on the wave picked', () => {
    const opened = openRoom({ ...ALONE, [NYLOCAS_START_WAVE_KEY]: '20' });
    opened.run(6);
    expect(opened.room().wave).toBe(20);
    expect(opened.nylos().every(({ state }) => state.wave === 20)).toBe(true);
  });

  it.each(REPLAY_WALKS)('walks wave $wave $lane $slot as in room $room', ({ wave, lane, slot, at }) => {
    const { find, run, engine } = openOnWave(wave);
    const nylo = find(lane, slot);
    for (const [age, tile] of Object.entries(at)) {
      run(Number(age) - nyloAge(nylo, engine.currentTick));
      expect(nylo.position, `age ${age}`).toEqual(tile);
    }
  });

  it('walks every wave as the plan reckons it', () => {
    for (let wave = 1; wave <= LAST_WAVE; wave++) {
      const { spawned, run, engine } = openOnWave(wave);
      const coming = comingWave(wave, 0);
      for (let age = 1; age <= 14; age++) {
        run(age - nyloAge(spawned[0], engine.currentTick));
        spawned.forEach((nylo, index) => {
          if (nylo.state.aggressive && age > FLOOR_AGE) return;
          expect(nylo.position, `wave ${wave}, ${coming[index].id}, age ${age}`).toEqual(
            positionIn(coming[index], age),
          );
        });
      }
    }
  });

  it('has one step around another already on its tile', () => {
    // bf750746: 10 W north went to (27, 28), as an 8 stood on (26, 28); the big 26 E to (35, 27), 23 E being on (36, 27).
    for (const [wave, lane, slot, taken, size, free] of [
      [10, 'west', 1, [26, 28], 1, [27, 28]],
      [26, 'east', 0, [36, 27], 2, [35, 27]],
    ] as const) {
      const { find, run, world, engine } = openOnWave(wave);
      const nylo = find(lane, slot);
      const standing = createNylo({
        id: 'standing',
        position: [taken[0], taken[1]],
        size,
        spawnTick: engine.currentTick,
        state: { wave: 1, lane, split: false, styles: ['mage'], aggressive: false, pillar: nylo.state.pillar },
      });
      world.registerNpc(standing);
      run(14);
      expect(standing.position).toEqual(taken);
      expect(nylo.position).toEqual(free);
    }
  });

  it('has an aggressive one stand for a tick inside the gate before it goes for a player', () => {
    // ee289ce0: 12 E north was on (36, 25) at age 11.
    const { find, run } = openOnWave(12);
    const nylo = find('east', 0);
    run(FLOOR_AGE);
    expect(nylo.position).toEqual([37, 25]);
    run(1);
    expect(nylo.position).toEqual([37, 25]);
    run(1);
    expect(nylo.position[0]).toBe(36);
  });

  it('gives no boss time for a room started late', () => {
    const opened = openRoom({ [NYLOCAS_START_WAVE_KEY]: '31' }, 1);
    while (opened.engine.currentTick < 200 && opened.engine.getState().encounterOutcome.phase === 'active')
      opened.run(1);
    expect(opened.engine.getState().encounterOutcome.phase).not.toBe('active');
    expect(opened.room().bossTick).toBeNull();
    expect(victoryResult(opened)).toBeNull();
  });

  it('stalls at the cap when nobody kills anything', () => {
    const opened = openRoom(ALONE);
    opened.run(80);
    const { stalls } = opened.room();
    expect(stalls.length).toBeGreaterThan(0);
    expect(stalls.every(({ alive }) => alive >= 12)).toBe(true);
  });

  it('changes the style of a flicker at ages 5 and 7', () => {
    const styles = ['melee', 'range', 'mage'] as const;
    expect([0, 4, 5, 6, 7, 40].map((age) => nyloStyleAtAge(styles, age))).toEqual([
      'melee',
      'melee',
      'range',
      'range',
      'mage',
      'mage',
    ]);
  });

  it('takes damage in its own style only, and none from the player again after the wrong one', () => {
    const right = besidePlayer(['melee']);
    right.engine.setAttackTarget('target');
    right.run(12);
    expect(right.nylo.vitals.hp).toBeLessThan(right.nylo.vitals.maxHp);
    expect(right.nylo.state.playerLockTick).toBeNull();

    // Unarmed is melee.
    const wrong = besidePlayer(['mage']);
    wrong.engine.setAttackTarget('target');
    wrong.run(12);
    expect(wrong.nylo.vitals.hp).toBe(wrong.nylo.vitals.maxHp);
    expect(wrong.nylo.state.playerLockTick).not.toBeNull();
    // Its style coming round does not undo the lock.
    (wrong.nylo.state as { styles: readonly string[] }).styles = ['melee'];
    wrong.run(8);
    expect(wrong.nylo.vitals.hp).toBe(wrong.nylo.vitals.maxHp);
  });

  it('leaves two smalls where a big dies or explodes, and none for a small', () => {
    for (const [size, splits] of [
      [2, 2],
      [1, 0],
    ] as const) {
      const opened = besidePlayer(['mage'], size);
      let seen = 0;
      for (let tick = 0; tick < EXPLOSION_AGE + 8 && opened.world.getNpc('target'); tick++) opened.run(1);
      seen = opened
        .nylos()
        .filter(({ state, spawnTick }) => state.split && spawnTick === opened.engine.currentTick).length;
      expect(opened.world.getNpc('target')).toBeNull();
      expect(seen).toBe(splits);
    }
  });

  it('plays the same room twice from the same seed', () => {
    const play = () => {
      const opened = openRoom({}, 9, true);
      opened.run(150);
      return JSON.stringify([
        opened.room(),
        opened.engine.getState().npcs.map(({ id, hp, position }) => [id, hp, position]),
      ]);
    };
    expect(play()).toBe(play());
  });

  it('is cleared by three bots, mostly without a stall before wave 28', () => {
    const early: number[] = [];
    for (let seed = 1; seed <= 10; seed++) {
      const opened = openRoom({}, seed, true);
      while (opened.engine.currentTick < 400 && opened.engine.getState().encounterOutcome.phase !== 'victory')
        opened.run(1);
      expect(opened.room().wave).toBe(31);
      expect(opened.engine.getState().encounterOutcome.phase).toBe('victory');
      expect(victoryResult(opened)).toMatchObject({ label: 'Boss spawn', value: roomTime(opened.room().bossTick!) });
      early.push(opened.room().stalls.filter(({ wave }) => wave < 28).length);
    }
    expect(early.filter((stalls) => stalls === 0).length).toBeGreaterThanOrEqual(5);
  }, 60_000);

  it('has the melee stay on 11 W big until it dies, with a teammate shooting it too', () => {
    let shared = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const { engine, run, room, nylos } = openRoom({}, seed, true);
      let started = false;
      while (engine.currentTick < 95) {
        const big = nylos().find(
          ({ state, size }) => state.wave === 11 && state.lane === 'west' && !state.split && size === 2,
        );
        run(1);
        if (!big || big.vitals.hp <= 0) continue;
        const attacked = (role: string) => room().bots.find((bot) => bot.role === role)!.attackedId;
        const melee = attacked('melee');
        if (started && melee) expect(melee, `room ${seed}, tick ${engine.currentTick}`).toBe(big.id);
        started ||= melee === big.id;
        if (started && attacked('range') === big.id) shared++;
      }
    }
    expect(shared).toBeGreaterThan(0);
  });

  it("has the melee use Dinh's special only on the energy it has", () => {
    let bashes = 0;
    for (const seed of [1, 2, 3, 4]) {
      const { run, room, world } = openRoom({}, seed, true);
      const energy = () => {
        const bot = world.getOwnedNpcs().find((npc) => npc.id === botId('melee'));
        // The bots come in on the first tick.
        return bot && botDefinition.isActor(bot) ? bot.state.specialAttack.energy : 100;
      };
      for (let tick = 0, had = energy(); tick < 290; tick++) {
        run(1);
        const melee = room().bots.find(({ role }) => role === 'melee')!;
        if (melee.weapon === 'bulwark' && melee.attackedId) {
          bashes++;
          expect(had).toBeGreaterThanOrEqual(50);
          expect(energy()).toBeLessThanOrEqual(had - 40);
        }
        had = energy();
      }
    }
    expect(bashes).toBeGreaterThan(2);
  });
});
