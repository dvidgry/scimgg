import type { NpcActor } from '../../core/actors/NpcActor';
import type { NpcAttackRequest } from '../../core/encounters/types';
import { createNpcDefinition, type DefinedNpcActor } from '../../core/npcs';
import { NYLOCAS_SUPPORT_NPC_ID } from '../../npcs/nylocas/constants';
import { createDefaultSpecialAttack, type SpecialAttackState } from '../../types/playerState';
import type { Coordinate } from '../../types/simulation';
import { hitShares, landChance, NYLOCAS_WEAPONS, type WeaponKey, weaponHitDelay } from './arsenal';
import type { NylocasRole } from './controls';

export interface BotState {
  readonly role: NylocasRole;
  nextAttackTick: number;
  readonly spent: Map<string, number>;
  /** What it is going for, for the marks and so that two do not go for the same one. */
  goal: { readonly targetId: string; readonly npcIds: readonly string[]; readonly weapon: WeaponKey } | null;
  /** This tick's steps and attack, for drawing. */
  path: readonly Coordinate[];
  attack: { readonly weapon: WeaponKey; readonly targetId: string } | null;
  weapon: WeaponKey;
  /** Its next damaging hit rebounds. */
  vengeance: boolean;
  vengeanceReadyTick: number;
  specialAttack: SpecialAttackState;
}

export type BotActor = DefinedNpcActor<BotState>;

/**
 * A teammate: the source of its hits and where it stands. The encounter moves it and makes its attacks after every
 * Nylocas's turn, as the player's come, and the scene draws it with a player's body.
 */
export const botDefinition = createNpcDefinition<BotState, undefined>({ id: 'tob-nylocas-bot', move: false });

export const BOT_STARTS: Readonly<Record<NylocasRole, Coordinate>> = {
  melee: [31, 25],
  range: [30, 24],
  mage: [33, 24],
};

/** The method's damage dealers are on the Lunar spellbook, the mage on Ancient Magicks. */
export const LUNAR_ROLES: ReadonlySet<NylocasRole> = new Set(['melee', 'range']);

const FIRST_WEAPON: Readonly<Record<NylocasRole, WeaponKey>> = { melee: 'scythe', range: 'bow', mage: 'ayak' };

export function botId(role: NylocasRole): string {
  return `nylocas-bot-${role}`;
}

export function createBot(role: NylocasRole): BotActor {
  const id = botId(role);
  return botDefinition.createActor(
    {
      id,
      kind: 'npc',
      role: 'npc',
      // Its own owner: that keeps it out of the hostile roster (`WorldState.getNpcs`).
      ownerId: id,
      archetypeId: id,
      npcTypeId: NYLOCAS_SUPPORT_NPC_ID,
      size: 1,
      alive: true,
      hidden: true,
      untargetable: true,
      passThruNpcs: true,
      blocksNpcMovement: false,
      position: [...BOT_STARTS[role]],
      previousPosition: [...BOT_STARTS[role]],
      facing: 0,
      vitals: { hp: 99, maxHp: 99 },
      hitpointRegenIntervalTicks: false,
      history: new Map(),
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
    {
      role,
      nextAttackTick: 0,
      spent: new Map(),
      goal: null,
      path: [],
      attack: null,
      weapon: FIRST_WEAPON[role],
      vengeance: false,
      vengeanceReadyTick: 0,
      specialAttack: createDefaultSpecialAttack(),
    },
  );
}

/** The attack's hits on each target, `targets[0]` first, rolled on `random`. */
export function rollBotHits(
  bot: NpcActor,
  weapon: WeaponKey,
  targets: readonly { readonly id: string; readonly size: 1 | 2; readonly distance: number }[],
  random: () => number,
): NpcAttackRequest[] {
  const { style, maxHit, leastShare = 0 } = NYLOCAS_WEAPONS[weapon];
  const impactDelayTicks = weaponHitDelay(weapon, targets[0].distance);
  return targets.flatMap(({ id, size }, place) =>
    hitShares(weapon, size, place).map((share): NpcAttackRequest => {
      const accurate = random() < landChance(weapon, size);
      const max = Math.floor(maxHit[size - 1] * share);
      const least = Math.floor(max * leastShare);
      // An accurate hit deals at least 1.
      const rolledDamage = Math.max(1, least + Math.floor(random() * (max - least + 1)));
      return {
        attackerId: bot.id,
        targetId: id,
        style: style === 'mage' ? 'magic' : style,
        attackKind: style === 'mage' ? 'magic_air' : style === 'range' ? 'range_arrow' : 'melee_slash',
        rolledDamage: accurate ? rolledDamage : 0,
        accuracySucceeded: accurate,
        impactDelayTicks,
        sourceDeathPolicy: 'cancel-before-impact',
      };
    }),
  );
}
