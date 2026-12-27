import type { PlayerActor } from '../../core/actors/PlayerActor';
import { openSpellbook } from '../../core/combat/lunarSpells';
import { canCastSpell } from '../../core/combat/runeAvailability';
import {
  DEATH_CHARGE_SPELL,
  SPELLBOOK_SWAP_SPELL,
  VENGEANCE_OTHER_SPELL,
  VENGEANCE_SPELL,
} from '../../data/spellRunes';
import type { NylocasLane } from '../../npcs/nylocas/constants';
import type { SpellbookType } from '../../types/spellbook';
import type { NylocasRole } from './controls';

/** A spell for the player to cast this tick, beside their hits. */
export interface NylocasCast {
  readonly spell: string;
  /** The book Spellbook Swap opens. */
  readonly choice?: SpellbookType;
}

/** The method: "Summon mage thrall as you enter the room" (nylocas-trio-method.md, "Spells"). */
export const NYLOCAS_THRALL = 'Resurrect Greater Ghost';
/** With fewer prayer points than this a thrall is left out: the last waves need them for the other prayers. */
export const THRALL_PRAYER_FLOOR = 45;
/** The swap holds the next attack back; this long before it is due, it costs nothing. */
export const SWAP_FREE_TICKS = 4;

/** The melee's Death Charge is after the 13 east big, the ranger's after their claw special on the 20 west one. */
export const CHARGE_AFTER: Readonly<Record<NylocasRole, { readonly wave: number; readonly lane: NylocasLane }>> = {
  melee: { wave: 13, lane: 'east' },
  range: { wave: 20, lane: 'west' },
  mage: { wave: 13, lane: 'east' },
};

export interface CastSituation {
  readonly player: PlayerActor;
  readonly hasThrall: boolean;
  /** Ticks until the player's next hit; null with none to come. */
  readonly nextHitTicks: number | null;
  /** No wave is in yet: the method has the thrall up as you enter, whatever it holds back. */
  readonly isEntering: boolean;
  /** The big that the method's Death Charge comes after is gone (`CHARGE_AFTER`). */
  readonly isChargeDue: boolean;
  readonly mateNeedsVengeance: boolean;
}

/** The Lunar player's cast now, or null. A swap's one spell is a thrall while none is up, else Death Charge. */
export function planCast({
  player,
  hasThrall,
  nextHitTicks,
  isEntering,
  isChargeDue,
  mateNeedsVengeance,
}: CastSituation): NylocasCast | null {
  const { combatTimers, combatSupplies } = player;
  if (combatSupplies.spellbook !== 'lunar') return null;
  const canPay = (spell: string) =>
    canCastSpell(spell, {
      equipment: player.equipment,
      inventory: player.inventory,
      runePouch: combatSupplies.runePouch ?? null,
      magicLevel: player.stats.magic.current,
    });
  const thrall =
    !hasThrall &&
    combatTimers.resurrectCooldownTicks === 0 &&
    player.prayerState.points >= THRALL_PRAYER_FLOOR &&
    canPay(NYLOCAS_THRALL);
  const charge = isChargeDue && combatTimers.deathChargeCooldownTicks === 0 && canPay(DEATH_CHARGE_SPELL);
  if (openSpellbook('lunar', combatTimers) !== 'lunar') {
    return thrall ? { spell: NYLOCAS_THRALL } : charge ? { spell: DEATH_CHARGE_SPELL } : null;
  }
  const isFree = isEntering || nextHitTicks === null || nextHitTicks >= SWAP_FREE_TICKS;
  if ((thrall || charge) && isFree && canPay(SPELLBOOK_SWAP_SPELL)) {
    return { spell: SPELLBOOK_SWAP_SPELL, choice: 'arceuus' };
  }
  const { lunar } = combatTimers;
  if (lunar && lunar.vengeanceCooldownTicks > 0) return null;
  if (!lunar?.vengeance) return canPay(VENGEANCE_SPELL) ? { spell: VENGEANCE_SPELL } : null;
  return mateNeedsVengeance && canPay(VENGEANCE_OTHER_SPELL) ? { spell: VENGEANCE_OTHER_SPELL } : null;
}
