# Dinh's bulwark

Covers Dinh's bulwark (`21015`), its Leagues recolor Dinh's blazing bulwark (`28682`, the same combat family) and its special,
Shield Bash. Gameval names are from RuneLite (BSD-2-Clause), `runelite-api/src/main/java/net/runelite/api/gameval/`. No capture or
recording has its attacks, so it is accepted with limitations (`WEAPON_VERIFICATION_LIMITATIONS` in
`src/data/equipmentVerification.ts`).

## Combat

From [/w/Dinh's_bulwark](https://oldschool.runescape.wiki/w/Dinh%27s_bulwark), read 2026-12-25:

- Two-handed, speed 5, range 1. Pummel (accurate, crush) is its one attacking style; Block does not attack.
- Pummel gains strength from worn defence: `max(0, (stab + slash + crush + ranged defence - 800) / 12 - 38)`. No rounding is
  given; the simulator floors it (`playerAttackRuntime.ts`). The Nylocas sets are far below the 314 average it needs.
- Shield Bash: 50% energy, "up to 10 enemies" within five tiles of the player, 20% more accuracy, on crush. The target is hit twice,
  the others once. Only the target is hit outside multi-combat. `src/core/combat/player/shieldBash.ts`.

## Clips and graphics

| Value | Id | Source |
| --- | --- | --- |
| Pummel | `HUMAN_DINHS_BULWARK_CRUSH` 7507 | name only |
| Idle, walk, run | 7508, 7510, 7509 | generated set and names |
| Shield Bash | `HUMAN_DINHS_BULWARK_BASH` 7511 | name only |
| Block | 7512 | name |
| Shield Bash graphic | `DINHS_BULWARK_GLOW_IDLE` 1336 | **assumed**: of the two bulwark glows, the one that is not the block's |

No sound id is known, so both attacks play the default swing's.

## Simulator policies

- With more than ten in the area, the target and the first nine in the scene's order (the oldest) are hit. The wiki does not say
  which. A Nylocas of another style takes up a place and takes no damage.
- The wiki's 5% drain of a hit monster's highest offensive stat is not simulated.
- Block's damage reduction, and the delay after switching to it, are not simulated.
