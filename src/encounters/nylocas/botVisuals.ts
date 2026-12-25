import { chebyshevDistanceToRect } from '../../core/combat/distance';
import { calculateProjectileEndTime, PROJ_ANIM_TIMINGS } from '../../core/combat/hitDelay';
import { VENGEANCE_OTHER_SPOTANIM_ID, VENGEANCE_SPOTANIM_ID } from '../../core/combat/lunarSpells';
import { getProjectileTiming } from '../../core/combat/weaponCombatData';
import {
  type EncounterGraphicCue,
  emitEncounterVisual,
  type NpcProjectileCue,
} from '../../core/events/encounterVisual';
import type { TickEvents } from '../../core/events/TickEvents';
import { getSpellVisuals } from '../../data/spellVisuals';
import { type CardinalDirection, getMeleeSweep, getWeaponCombatVisuals } from '../../data/weaponCombatVisuals';
import { actorVisualTarget } from '../../npcs/projectileCue';
import type { Coordinate } from '../../types/simulation';
import { NYLOCAS_WEAPONS, type WeaponKey } from './arsenal';

export const BARRAGE_SPELL = 'Ice Barrage';
const DIRECTIONS: readonly CardinalDirection[] = ['south', 'north', 'east', 'west'];
const WEAPON_KEYS = Object.keys(NYLOCAS_WEAPONS) as WeaponKey[];

function shotVisuals(weapon: WeaponKey) {
  const { itemId, ammoId } = NYLOCAS_WEAPONS[weapon];
  return weapon === 'barrage' ? undefined : getWeaponCombatVisuals(itemId, ammoId);
}

/** Every graphic a bot's attack draws, for the render config to load. */
export const BOT_SPOTANIMS: readonly number[] = [
  ...new Set(
    WEAPON_KEYS.flatMap((weapon) => {
      const shot = shotVisuals(weapon);
      return [
        shot?.projectileId,
        shot?.hitSpotanim,
        ...DIRECTIONS.map((direction) => getMeleeSweep(NYLOCAS_WEAPONS[weapon].itemId, direction)?.spotAnimId),
      ];
    })
      .concat(getSpellVisuals(BARRAGE_SPELL)?.hitSpotanimId)
      .filter((id): id is number => id !== undefined && id >= 0),
  ),
  VENGEANCE_SPOTANIM_ID,
  VENGEANCE_OTHER_SPOTANIM_ID,
];

/** Vengeance's graphic on the teammate who has it now. */
export function emitBotVengeance(events: TickEvents, actorId: string, fromSelf: boolean): void {
  emitEncounterVisual(events, {
    animations: [],
    projectiles: [],
    graphics: [
      {
        spotAnimId: fromSelf ? VENGEANCE_SPOTANIM_ID : VENGEANCE_OTHER_SPOTANIM_ID,
        target: { kind: 'attached', actorId },
        delayCycles: 0,
        height: 0,
      },
    ],
  });
}

/** The shot or the sweep of a bot's attack, as the player's own is drawn. Its body's clip is the scene's. */
export function emitBotAttack(
  events: TickEvents,
  weapon: WeaponKey,
  from: Coordinate,
  target: { readonly id: string; readonly size: number; readonly position: Coordinate },
): void {
  const { itemId } = NYLOCAS_WEAPONS[weapon];
  const projectiles: NpcProjectileCue[] = [];
  const graphics: EncounterGraphicCue[] = [];
  const distance = chebyshevDistanceToRect(...from, ...target.position, target.size);
  const shot = shotVisuals(weapon);
  const timing = weapon === 'barrage' ? PROJ_ANIM_TIMINGS.magic_spell : getProjectileTiming(itemId);
  if (timing) {
    const arrival = calculateProjectileEndTime(timing, distance);
    if (shot && shot.projectileId >= 0) {
      projectiles.push({
        spotAnimId: shot.projectileId,
        sourcePosition: [from[0] + 0.5, from[1] + 0.5],
        target: actorVisualTarget(target),
        startDelayCycles: timing.delay,
        endDelayCycles: arrival,
        slope: shot.projectileSlope,
        startOffset: timing.progress,
        startHeight: shot.projectileStartHeight,
        endHeight: shot.projectileEndHeight,
      });
    }
    const spell = weapon === 'barrage' ? getSpellVisuals(BARRAGE_SPELL) : undefined;
    const impact = spell ? spell.hitSpotanimId : shot?.hitSpotanim;
    if (impact !== undefined && impact >= 0) {
      graphics.push({
        spotAnimId: impact,
        target: { kind: 'attached', actorId: target.id },
        delayCycles: arrival,
        height: spell ? 0 : (shot?.hitSpotanimHeight ?? 0),
      });
    }
  } else {
    const dx = Math.min(Math.max(from[0], target.position[0]), target.position[0] + target.size - 1) - from[0];
    const dy = Math.min(Math.max(from[1], target.position[1]), target.position[1] + target.size - 1) - from[1];
    const sweep = getMeleeSweep(itemId, dy < 0 ? 'south' : dy > 0 ? 'north' : dx > 0 ? 'east' : 'west');
    if (sweep) {
      graphics.push({
        spotAnimId: sweep.spotAnimId,
        target: { kind: 'tile', position: [from[0] + Math.sign(dx), from[1] + Math.sign(dy)] },
        delayCycles: sweep.delayCycles,
        height: sweep.height,
      });
    }
  }
  if (projectiles.length + graphics.length > 0) emitEncounterVisual(events, { animations: [], projectiles, graphics });
}
