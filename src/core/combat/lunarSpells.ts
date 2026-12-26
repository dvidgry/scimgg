import type { SpellbookType } from '../../types/spellbook';

/** Vengeance and Spellbook Swap on the player. Absent from the timers until the first Lunar cast. */
export interface LunarTimers {
  /** The next damaging hit rebounds. It lasts until then (/w/Vengeance). */
  readonly vengeance: boolean;
  /** Ticks until the player may cast Vengeance or Vengeance Other again: one cooldown for both. */
  readonly vengeanceCooldownTicks: number;
  /** The book Spellbook Swap has opened in place of the player's own, for one spell. */
  readonly swapBook: SpellbookType | null;
  readonly swapTicks: number;
}

/** "Once every 30 seconds" (/w/Vengeance). */
export const VENGEANCE_COOLDOWN_TICKS = 50;
/** "Two minutes", or one spell (/w/Spellbook_Swap; the cache's own line: "for 1 spell cast"). */
export const SPELLBOOK_SWAP_TICKS = 200;
/** "Will prevent interaction for 4 ticks" (/w/Spellbook_Swap). Simulator policy: that is the next attack only. */
export const SPELLBOOK_SWAP_ATTACK_DELAY_TICKS = 4;

export const SWAPPABLE_SPELLBOOKS: readonly SpellbookType[] = ['arceuus', 'ancient', 'standard'];

/**
 * RuneLite's `GraphicID.VENGEANCE` and `VENGEANCE_OTHER` (its timers read them off casts; `gameval` names the two the
 * other way round).
 */
export const VENGEANCE_SPOTANIM_ID = 726;
export const VENGEANCE_OTHER_SPOTANIM_ID = 725;

const NONE: LunarTimers = { vengeance: false, vengeanceCooldownTicks: 0, swapBook: null, swapTicks: 0 };

export function updateLunar(timers: LunarTimers | undefined, change: Partial<LunarTimers>): LunarTimers {
  return { ...(timers ?? NONE), ...change };
}

export function tickLunar(timers: LunarTimers): LunarTimers {
  const swapTicks = Math.max(0, timers.swapTicks - 1);
  return {
    vengeance: timers.vengeance,
    vengeanceCooldownTicks: Math.max(0, timers.vengeanceCooldownTicks - 1),
    swapBook: swapTicks > 0 ? timers.swapBook : null,
    swapTicks,
  };
}

/** The spellbook open now. The supplies keep the player's own through a swap, so a restart or a save has that one. */
export function openSpellbook(own: SpellbookType, { lunar }: { readonly lunar?: LunarTimers }): SpellbookType {
  return lunar?.swapBook ?? own;
}

/** "75% of the damage", rounded down, at least 1 (/w/Vengeance). A 0 hit rebounds nothing and leaves it on. */
export function vengeanceDamage(damage: number): number {
  return damage > 0 ? Math.max(1, Math.floor(damage * 0.75)) : 0;
}
