import { afterEach, describe, expect, it } from 'vitest';
import { createEmptyCombatSupplies } from '../../../../types/encounterLoadout';
import { createEmptyStats } from '../../../../types/equipmentStats';
import { setArenaConfig } from '../../../constants';
import { TickEvents } from '../../../events/TickEvents';
import { WorldState } from '../../../WorldState';
import { CombatSystem } from '../../CombatSystem';
import { processPlayerAutoAttack } from '../PlayerAutoAttackSystem';
import { selectPlayerAttackProfile } from '../playerAttackProfileSelection';
import { baselineNpc, baselinePlayer } from './playerAttackActors';

const BULWARK = 21015;
const BLAZING_BULWARK = 28682;
afterEach(() => setArenaConfig({ bounds: null, walkableTiles: null, collisionMap: null }, true));

/** Attacks 'primary' from the baseline player's tile; every accuracy roll lands, every damage roll is the highest. */
function attack(
  others: readonly { id: string; offset: [number, number]; size?: number }[],
  options: { weapon?: number; special?: boolean; multiCombat?: boolean; defence?: number } = {},
) {
  setArenaConfig({ bounds: null, walkableTiles: null, collisionMap: null }, true);
  const defence = options.defence ?? 0;
  const player = baselinePlayer({
    isSpecialAttackActive: options.special ?? true,
    equipment: { weapon: options.weapon ?? BULWARK },
    equipmentStats: {
      ...createEmptyStats(),
      attackCrush: 124,
      meleeStrength: 38,
      attackSpeed: 5,
      attackRange: 1,
      defenceStab: defence,
      defenceSlash: defence,
      defenceCrush: defence,
      defenceRanged: defence,
    },
    attackTarget: 'primary',
    selectedAttackStyleIndex: 0,
  });
  const [x, y] = player.position;
  const world = new WorldState();
  world.tick = 10;
  world.actors.set(player.id, player);
  for (const { id, offset, size = 1 } of [{ id: 'primary', offset: [1, 0] as [number, number] }, ...others]) {
    world.actors.set(id, baselineNpc(id, [x + offset[0], y + offset[1]], { size }));
  }
  let rolls = 0;
  processPlayerAutoAttack(player, {
    world,
    tickEvents: new TickEvents(),
    combatSystem: new CombatSystem(),
    infiniteHealth: true,
    onDamageApplied: () => {},
    combatSupplies: createEmptyCombatSupplies(),
    ...(options.multiCombat === undefined ? {} : { encounterRules: { multiCombat: options.multiCombat } }),
    lookupItemStats: () => null,
    // An accuracy roll of 0 lands; a damage roll just under 1 is the highest.
    random: () => (rolls++ % 2 === 0 ? 0 : 0.999999),
  });
  return { player, targets: world.pendingHits.map(({ targetId }) => targetId), hits: world.pendingHits };
}

describe('Shield Bash', () => {
  it.each([BULWARK, BLAZING_BULWARK])('%i hits its target twice and the others within five tiles once', (weapon) => {
    const { targets, player } = attack(
      [
        { id: 'corner', offset: [-5, 5] },
        { id: 'beyond', offset: [-6, 0] },
        // Its south-west tile is six away, its near edge five.
        { id: 'big', offset: [-6, -2], size: 2 },
      ],
      { weapon },
    );
    expect([...targets].sort()).toEqual(['big', 'corner', 'primary', 'primary']);
    expect(player.specialAttack.energy).toBe(50);
  });

  it('hits ten at most', () => {
    const crowd = Array.from({ length: 14 }, (_, at) => ({
      id: `n${at}`,
      offset: [(at % 5) - 2, 2 + Math.floor(at / 5)] as [number, number],
    }));
    expect(new Set(attack(crowd).targets).size).toBe(10);
  });

  it('is an ordinary single hit without the special, and hits the target alone in single combat', () => {
    const others = [{ id: 'other', offset: [0, 1] as [number, number] }];
    expect(attack(others, { special: false }).targets).toEqual(['primary']);
    expect(new Set(attack(others, { multiCombat: false }).targets)).toEqual(new Set(['primary']));
  });

  it('rolls at 20% more accuracy and the ordinary max hit, on the target and on the others', () => {
    const profile = (isSecondaryTarget: boolean) =>
      selectPlayerAttackProfile({ weaponId: BULWARK, targetSize: 1, isSpecialAttack: true, isSecondaryTarget });
    const accuracy = { kind: 'standard', attackRollStages: [{ numerator: 6, denominator: 5 }] };
    expect(profile(false)).toMatchObject({ kind: 'independentMultiHit', accuracy });
    expect(profile(true)).toMatchObject({ kind: 'singleHit', maxHit: { kind: 'base' }, hit: { accuracy } });
  });

  it('gains strength from worn defence past an average of 314', () => {
    const damage = (defence: number) => attack([], { special: false, defence }).hits[0].rolledDamage;
    expect(damage(313)).toBe(damage(0));
    // (4 x 464 - 800) / 12 - 38 = 50 more strength.
    expect(damage(464)).toBeGreaterThan(damage(314));
  });
});
