import type { Coordinate } from '../../../types/simulation';
import type { NpcActor } from '../../actors/NpcActor';
import { chebyshevDistance } from '../../coordinates';

/**
 * Shield Bash, Dinh's bulwark's special (/w/Dinh's_bulwark § Special attack, read 2026-12-25): "hits up to 10 enemies ... in
 * a 11×11 area around the player (thus up to five tiles away from the player) with 20% increased accuracy, consuming 50%"
 * energy, against crush. "The targeted monster gets hit twice by the attack, while all other monsters get hit once."
 *
 * Which ten when more are in the area is not stated: here the first in the scene's order, the oldest (simulator policy).
 * Its 5% drain of the highest offensive stat is not simulated: no NPC here fights worse for a drained one.
 */

/** "Up to 10 enemies", the main target among them. */
export const SHIELD_BASH_MAX_TARGETS = 10;
/** "Up to five tiles away from the player." */
export const SHIELD_BASH_RADIUS = 5;

/** Tiles from `tile` to the NPC's nearest tile. */
function distanceTo(
  { position: [x, y], size }: Pick<NpcActor, 'position' | 'size'>,
  tile: Readonly<Coordinate>,
): number {
  const nearest: Coordinate = [
    Math.min(Math.max(tile[0], x), x + size - 1),
    Math.min(Math.max(tile[1], y), y + size - 1),
  ];
  return chebyshevDistance(nearest, [tile[0], tile[1]]);
}

/** Every one in the area but the target, as many as one bash hits. */
export function selectShieldBashTargets<Npc extends Pick<NpcActor, 'id' | 'position' | 'size'>>(
  player: Readonly<Coordinate>,
  primary: Pick<Npc, 'id'>,
  candidates: readonly Npc[],
  canTarget: (candidate: Npc) => boolean = () => true,
): readonly Npc[] {
  return candidates
    .filter(
      (candidate) =>
        candidate.id !== primary.id && distanceTo(candidate, player) <= SHIELD_BASH_RADIUS && canTarget(candidate),
    )
    .slice(0, SHIELD_BASH_MAX_TARGETS - 1);
}
