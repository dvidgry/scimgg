import { describe, expect, it } from 'vitest';
import { SimulationEngine } from '../../../core/SimulationEngine';
import type { WorldState } from '../../../core/WorldState';
import { EXPLOSION_AGE, NYLOCAS_STYLES } from '../../../npcs/nylocas/constants';
import { createNylo, type NyloActor, nyloDefinition, nyloStyleAtAge } from '../../../npcs/nylocas/nylo';
import type { MechanicsConfig } from '../../../types/simulation';
import { botDefinition, botId } from '../bots';
import { isRoomFloor, NYLOCAS_KIND } from '../constants';
import { NYLOCAS_BOTS_KEY, NYLOCAS_ROLE_KEY, NYLOCAS_START_WAVE_KEY } from '../controls';
import { NylocasEncounter } from '../NylocasEncounter';
import type { NylocasPublicState } from '../snapshot';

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

  it('gives no boss time for a room started late', () => {
    const opened = openRoom({ [NYLOCAS_START_WAVE_KEY]: '31' }, 1);
    while (opened.engine.currentTick < 200 && opened.engine.getState().encounterOutcome.phase === 'active')
      opened.run(1);
    expect(opened.engine.getState().encounterOutcome.phase).not.toBe('active');
    expect(opened.room().bossTick).toBeNull();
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
      early.push(opened.room().stalls.filter(({ wave }) => wave < 28).length);
    }
    expect(early.filter((stalls) => stalls === 0).length).toBeGreaterThanOrEqual(5);
  }, 60_000);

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
