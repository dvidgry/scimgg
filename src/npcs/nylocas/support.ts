import type { NpcFormulaStats } from '../../core/actors/types';
import { createNpcDefinition, type NpcDefinitionContext } from '../../core/npcs';
import {
  NYLOCAS_SUPPORT_NPC_ID,
  NYLOCAS_SUPPORT_SIZE,
  type NylocasPillar,
  type PillarKey,
  SUPPORT_MAX_HP,
} from './constants';

export interface SupportConfig {
  readonly collapse: (key: PillarKey, context: NpcDefinitionContext) => void;
}

/** The target the Nylocas hit on each pillar. The pillar itself is the map's. */
export const supportDefinition = createNpcDefinition<{ readonly key: PillarKey }, SupportConfig>({
  id: 'tob-nylocas-support',
  move: false,
  onDamageResolved: ({ actor, damage, config, context }) => {
    if (damage.hpBefore > 0 && damage.hpAfter <= 0) config.collapse(actor.state.key, context);
  },
});

const FORMULA_STATS: NpcFormulaStats = {
  levels: { attack: 1, strength: 1, defence: 1, ranged: 1, magic: 1 },
  offensive: { atk: 0, ranged: 0, magic: 0, str: 0, rangedStr: 0, magicStr: 0 },
  defensive: { stab: 0, slash: 0, crush: 0, rangedLight: 0, rangedStandard: 0, rangedHeavy: 0, magic: 0 },
};

export function supportId(key: PillarKey): string {
  return `nylocas-support-${key}`;
}

export function createSupport({ key, position }: NylocasPillar) {
  return supportDefinition.createActor(
    {
      id: supportId(key),
      kind: 'npc',
      role: 'npc',
      archetypeId: 'Support',
      npcTypeId: NYLOCAS_SUPPORT_NPC_ID,
      size: NYLOCAS_SUPPORT_SIZE,
      alive: true,
      position: [...position],
      previousPosition: [...position],
      facing: 0,
      lockedFacing: 0,
      vitals: { hp: SUPPORT_MAX_HP, maxHp: SUPPORT_MAX_HP },
      hitpointRegenIntervalTicks: false,
      history: new Map(),
      formulaStats: structuredClone(FORMULA_STATS),
      spawnTick: 0,
      untargetable: true,
      healthBarWhenUntargetable: true,
      blocksNpcMovement: false,
      combat: {
        attackSpeed: 1,
        attackRange: 0,
        attackStyle: 'typeless',
        nextActionTick: 0,
        targetId: null,
        lastAttackTick: null,
        animations: { idle: null, walk: null, run: null, attack: null, death: null },
      },
    },
    { key },
  );
}
