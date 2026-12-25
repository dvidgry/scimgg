import { describe, expect, it } from 'vitest';
import type { PlayerActor } from '../../../core/actors/PlayerActor';
import {
  openSpellbook,
  SPELLBOOK_SWAP_ATTACK_DELAY_TICKS,
  SPELLBOOK_SWAP_TICKS,
  updateLunar,
  VENGEANCE_COOLDOWN_TICKS,
} from '../../../core/combat/lunarSpells';
import { SimulationEngine } from '../../../core/SimulationEngine';
import type { WorldState } from '../../../core/WorldState';
import { EQUIPMENT_PRESETS } from '../../../data/playerPresets';
import { createNylo, type NyloActor } from '../../../npcs/nylocas/nylo';
import { createEmptyCombatSupplies } from '../../../types/encounterLoadout';
import { type BotActor, botId } from '../bots';
import { type CastSituation, NYLOCAS_THRALL, planCast, THRALL_PRAYER_FLOOR } from '../casts';
import { NYLOCAS_BOTS_KEY, NYLOCAS_ROLE_KEY, type NylocasRole } from '../controls';
import { NylocasEncounter } from '../NylocasEncounter';
import { nylocasOf } from './guideRoom';

function openRoom(role: NylocasRole = 'melee', bots = true) {
  const mechanics = { infiniteHealth: true, [NYLOCAS_ROLE_KEY]: role, [NYLOCAS_BOTS_KEY]: bots };
  const encounter = new NylocasEncounter({}, 1);
  encounter.configureRunStart(mechanics);
  const engine = new SimulationEngine({ encounter, startPos: [32, 25], combatSeed: 1, mechanics });
  const preset = EQUIPMENT_PRESETS.nylocas[role];
  engine.setEquipment(preset.equipment);
  engine.setInventory(preset.inventory);
  engine.setCombatSupplies({ ...createEmptyCombatSupplies(), ...preset.supplies });
  const world = Reflect.get(engine, 'worldState') as WorldState;
  const player = world.getPlayer() as PlayerActor;
  const run = (ticks: number) => {
    for (let tick = 0; tick < ticks; tick++) engine.advanceTick([32, 25]);
  };
  const lunar = (spellName: string, choice?: string) => {
    engine.applyAction({ type: 'castLunar', spellName, choice });
    run(1);
  };
  const book = () => openSpellbook(player.combatSupplies.spellbook, player.combatTimers);
  const bot = (of: NylocasRole) => world.getNpc(botId(of)) as BotActor;
  return { engine, world, player, run, lunar, book, bot };
}

/** An aggressive melee one beside `position`, about to swing at whoever it picked. */
function addAttacker({ world, engine }: ReturnType<typeof openRoom>): NyloActor {
  const nylo = createNylo({
    id: 'attacker',
    position: [33, 25],
    size: 2,
    spawnTick: engine.currentTick,
    state: { wave: 1, lane: 'east', split: false, styles: ['mage'], aggressive: true, pillar: 'northEast' },
  });
  world.registerNpc(nylo);
  return nylo;
}

describe('Spellbook Swap', () => {
  it('opens the book for one spell, leaving the loadout on Lunar', () => {
    const { player, lunar, book, engine, run } = openRoom();
    lunar('Spellbook Swap', 'arceuus');
    expect(book()).toBe('arceuus');
    expect(engine.getCombatSupplies().spellbook).toBe('lunar');
    engine.applyAction({ type: 'castDeathCharge' });
    run(1);
    expect(player.combatTimers.deathChargeActiveTicks).toBeGreaterThan(0);
    expect(book()).toBe('lunar');
  });

  it('closes it unused after two minutes', () => {
    const { lunar, book, run } = openRoom('melee', false);
    lunar('Spellbook Swap', 'arceuus');
    run(SPELLBOOK_SWAP_TICKS - 2);
    expect(book()).toBe('arceuus');
    run(1);
    expect(book()).toBe('lunar');
  });

  it('holds the next attack back, and never brings one forward', () => {
    const { engine, lunar } = openRoom();
    lunar('Spellbook Swap', 'arceuus');
    expect(engine.getState().playerNextAttackTick).toBe(engine.currentTick + SPELLBOOK_SWAP_ATTACK_DELAY_TICKS);
  });

  it('needs the Lunar book, and a book to open', () => {
    const mage = openRoom('mage');
    mage.lunar('Spellbook Swap', 'arceuus');
    expect(mage.book()).toBe('ancient');
    const melee = openRoom();
    melee.lunar('Spellbook Swap');
    expect(melee.book()).toBe('lunar');
  });
});

describe('Vengeance', () => {
  it('shares its cooldown with Vengeance Other', () => {
    const { player, lunar, run } = openRoom('melee', false);
    lunar('Vengeance');
    expect(player.combatTimers.lunar).toMatchObject({
      vengeance: true,
      vengeanceCooldownTicks: VENGEANCE_COOLDOWN_TICKS - 1,
    });
    player.combatTimers = {
      ...player.combatTimers,
      lunar: updateLunar(player.combatTimers.lunar, { vengeance: false }),
    };
    run(VENGEANCE_COOLDOWN_TICKS - 2);
    lunar('Vengeance');
    expect(player.combatTimers.lunar?.vengeanceCooldownTicks).toBe(0);
    // By the cooldown, as something may hit the player the tick it is cast and spend it.
    lunar('Vengeance');
    expect(player.combatTimers.lunar?.vengeanceCooldownTicks).toBe(VENGEANCE_COOLDOWN_TICKS - 1);
  });

  it("damages a Nylocas of any style: the player's own", () => {
    const opened = openRoom('melee', false);
    opened.run(1);
    const nylo = addAttacker(opened);
    opened.player.combatTimers = {
      ...opened.player.combatTimers,
      lunar: updateLunar(undefined, { vengeance: true }),
    };
    for (let tick = 0; tick < 40 && opened.player.combatTimers.lunar?.vengeance; tick++) opened.run(1);
    expect(opened.player.combatTimers.lunar?.vengeance).toBe(false);
    opened.run(1);
    expect(nylo.vitals.hp).toBeLessThan(nylo.vitals.maxHp);
  });

  it('damages it from a teammate too, whose Vengeance is spent on a hit they do not feel', () => {
    const opened = openRoom('mage');
    opened.run(1);
    const nylo = addAttacker(opened);
    const targets = Reflect.get(Reflect.get(opened.engine, 'encounter') as object, 'fightTargets') as Map<
      string,
      string
    >;
    targets.set(nylo.id, botId('melee'));
    const bot = opened.bot('melee');
    bot.state.nextAttackTick = Number.POSITIVE_INFINITY;
    opened.bot('range').state.nextAttackTick = Number.POSITIVE_INFINITY;
    expect(bot.state.vengeance).toBe(true);
    for (let tick = 0; tick < 40 && bot.state.vengeance; tick++) opened.run(1);
    expect(bot.state.vengeance).toBe(false);
    opened.run(2);
    expect(nylo.vitals.hp).toBeLessThan(nylo.vitals.maxHp);
    expect(bot.vitals.hp).toBe(bot.vitals.maxHp);
  });

  it('Other goes to the mage first, and is not cast with nobody to take it', () => {
    const { bot, lunar, player, run } = openRoom();
    run(1);
    expect(bot('mage').state.vengeance).toBe(false);
    lunar('Vengeance Other');
    expect(bot('mage').state.vengeance).toBe(true);
    expect(player.combatTimers.lunar?.vengeanceCooldownTicks).toBeGreaterThan(0);

    const alone = openRoom('melee', false);
    alone.lunar('Vengeance Other');
    expect(alone.player.combatTimers.lunar).toBeUndefined();
  });

  it("is on the damage dealers from the start, and reaches a mage player by a bot's Vengeance Other", () => {
    const { engine, player, run } = openRoom('mage');
    run(1);
    expect(nylocasOf(engine.getState()).bots.map(({ role, vengeance }) => [role, vengeance])).toEqual([
      ['melee', true],
      ['range', true],
    ]);
    expect(player.combatTimers.lunar?.vengeance).not.toBe(true);
    run(VENGEANCE_COOLDOWN_TICKS);
    expect(player.combatTimers.lunar?.vengeance).toBe(true);
  });
});

describe('the cast the guide asks for', () => {
  const { player: melee } = openRoom();
  const situation = (change: Partial<CastSituation> = {}, player: Partial<PlayerActor> = {}): CastSituation => ({
    player: { ...melee, ...player },
    hasThrall: true,
    nextHitTicks: 2,
    isEntering: false,
    afterThirteenBig: false,
    mateNeedsVengeance: false,
    ...change,
  });
  const lunar = (change: Parameters<typeof updateLunar>[1]) => ({
    combatTimers: { ...melee.combatTimers, lunar: updateLunar(undefined, change) },
  });
  const swap = { spell: 'Spellbook Swap', choice: 'arceuus' };

  it('is a swap for a thrall when it costs no attack, then the thrall', () => {
    expect(planCast(situation({ hasThrall: false, nextHitTicks: 4 }))).toEqual(swap);
    expect(planCast(situation({ hasThrall: false, nextHitTicks: 3 }))).toEqual({ spell: 'Vengeance' });
    // On entering it comes first all the same.
    expect(planCast(situation({ hasThrall: false, nextHitTicks: 3, isEntering: true }))).toEqual(swap);
    const swapped = lunar({ swapBook: 'arceuus', swapTicks: 9 });
    expect(planCast(situation({ hasThrall: false }, swapped))).toEqual({ spell: NYLOCAS_THRALL });
  });

  it('is a swap for Death Charge only after the 13 east big', () => {
    expect(planCast(situation({ nextHitTicks: 4 }))).toEqual({ spell: 'Vengeance' });
    expect(planCast(situation({ nextHitTicks: 4, afterThirteenBig: true }))).toEqual(swap);
    const swapped = lunar({ swapBook: 'arceuus', swapTicks: 9 });
    expect(planCast(situation({ afterThirteenBig: true }, swapped))).toEqual({ spell: 'Death Charge' });
  });

  it('leaves the thrall out once the prayer points are needed', () => {
    const points = (left: number) => ({ prayerState: { ...melee.prayerState, points: left } });
    const free = { hasThrall: false, nextHitTicks: 9 };
    expect(planCast(situation(free, points(THRALL_PRAYER_FLOOR)))).toEqual(swap);
    expect(planCast(situation(free, points(THRALL_PRAYER_FLOOR - 1)))).toEqual({ spell: 'Vengeance' });
  });

  it('is Vengeance, then Vengeance Other for a mate without it, and nothing on the cooldown', () => {
    const venged = lunar({ vengeance: true });
    expect(planCast(situation({ mateNeedsVengeance: true }, venged))).toEqual({ spell: 'Vengeance Other' });
    expect(planCast(situation({}, venged))).toBeNull();
    expect(planCast(situation({ mateNeedsVengeance: true }, lunar({ vengeanceCooldownTicks: 1 })))).toBeNull();
  });

  it('is nothing for the mage, on Ancient Magicks', () => {
    const { player } = openRoom('mage');
    expect(planCast({ ...situation({ hasThrall: false, nextHitTicks: 9 }), player })).toBeNull();
  });
});
