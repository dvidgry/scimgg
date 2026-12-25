# Doom of Mokhaiotl, delve 8: the guide's method

What the Doom Delve 8 Guide plugin (`src/encounters/doom/delveGuide.ts`) tells the player to do. The fight's own
rules are in [doom-facts-spec.md](doom-facts-spec.md) and [doom-policy.md](doom-policy.md).

## Sources, and what is the simulator's own

- Wiki: <https://oldschool.runescape.wiki/w/Doom_of_Mokhaiotl/Strategies?oldid=15434940>. It states what to do:
  luring his runs onto rocks (Rockblock, Double Rockblock), praying again once the second rock has shattered, killing
  larvae near him in his shield, any hit restarting the burrow's charge, attacking the far volatile earth first and
  the near one second, a halberd or scythe for the punish, and not standing beside him.
- It gives no tiles and no ticks. Every tile and tick below was worked out on this simulator's engine and is **the
  simulator's own route**, not a community one.
- Tile packs by [Real Mango](https://www.youtube.com/watch?v=ULu5XC2weus) and
  [DefBigbeast](https://www.youtube.com/watch?v=J20rJ0w37tg) are in the app already. The videos were not read frame
  by frame, so nothing here is checked against them.

## Conventions

A click made while tick n shows acts on n + 1. Each of his hazards is judged on the tile the player ended the tick
before on, so to be clear of something on tick n, stand clear as n - 1 ends.

There is no fixed route: he, the rocks and the acid are somewhere else every fight. The guide plans the next 14
ticks afresh each tick, from the published state, and these are the rules it plans by.

## The method

| Part | Counted from | Player does | Boss does, and why | Room for error |
| --- | --- | --- | --- | --- |
| Normal form | his attack | Shoots from 2 to 7 tiles out, never beside him | Attacks every 4 ticks, landing 5 later; beside him, his tongue goes through prayer | Beside him between his turns costs nothing |
| Rock Throw, T | the throw | Off each rock's tiles before it lands; the tile it was aimed at becomes a wall | Shatters on T+6 and T+9 (prayers off), lands on T+9 and T+12, orbs land on T+10 to T+15, his next turn is T+12 | Pray again on the tick after each shatter |
| Melee charge | the charge, T+2 | Swings a halberd from two tiles out, no sooner than T+4 | His beam is due on T+16; the swing ends the charge and his next turn comes 6 ticks after it | From T+4 to T+15 |
| Demonic shield | the shield | Demonbane on him, and larvae killed within 3 tiles of his centre, each with its own style | 500 to break; the 17-tick charge starts again on a demonbane hit; a larva dying on him takes 100 off | Restart the charge with 9 ticks left |
| Burrow | his burrowed form, F | Stands where the run he draws ends on a rock, then out of its way | First run on F+6. The eye goes out 3 ticks before a run, toward the tile the player stood on the tick before that | None on the lure tick |
| Slam | the run's last step | Behind a rock, unless he is parked on one | 7 ticks later; the next run 7 after that; three runs | One tick |
| Burrow charge | the last hit on him | Hits him with anything | A beam after 20 ticks with no hit | Restart it with 9 ticks left |
| Volatile earth, S | its appearance | Attacks one far from the other first, then the near one so that the shield is up 2 ticks before the first wave | Live from S+6; the first of five waves on S+21, 2 ticks apart; the shield rises at the second and walks to the first | One tick early or late on the second |
| Under the shield | the first wave | Walks with it, one tile a tick, and shoots only from under it | He attacks again on the tick after the last wave | None: its cover is a tick old as a wave lands |

### Why the punish waits until T+4

His next turn is 6 ticks after the swing. Swing on T+3 and a Rock Throw then shatters, switching prayers off, on
T+15: the tick the first throw's last orb lands. It hits for up to 65 with no prayer able to stop it.

## What goes wrong

Each was seen while the rules were being worked out, or by taking one out:

- **Shots called off by moving while a charge runs down:** the beam, 99.
- **Lured to the wrong tile:** he ends off the rock, and the slam needs cover instead.
- **Earths less than 8 apart:** the shield arrives early and goes, leaving the last waves uncovered.
- **Late at the second earth:** the first wave lands, 30 to 40.
- **Beside him on the tick after the last wave:** his tongue, 14 to 27 through prayer.
- **Clicking where a rock is about to stand:** the walk stops short, on acid or in the open.
- **A long walk clicked just before a run:** the run breaks rocks, and the walk turns through the gap, under him. The
  guide asks for one tick's walk at a time while he runs.

## The guide on screen

The click due now is filled in green with its reason; the next is outlined in yellow with the ticks left. "Wait" on
the player's own tile means hold still. The reasons:

| Reason | Means |
| --- | --- |
| Punish | Swing the halberd (scythe or Emberlight without one) before the beam |
| Range, Magic, Melee | Kill that larva with that style: Scorching bow, Purging staff, Emberlight |
| Break shield | Demonbane on him |
| Lure on rock, Lure | Stand here for the eye; the first ends his run on a rock |
| Out of his way, Behind rock | Clear of the run, covered from the slam |
| 1st earth, 2nd earth, To 2nd earth, Under shield | The shockwaves, in order |
| Dodge | Off a falling rock's tiles |
| Off the acid | Before he appears |

It works from any of Practice's phase choices, which is the way to drill one part. It needs a Twisted or Scorching
bow, and says nothing without one. It leaves prayers, food and potions to the player.

## Auto mode

An option under the plugin, off by default (`delveAutoplay.ts`, `useDoomDelveAutoplay.ts`). It makes the guide's due
click as each tick shows, through the handlers the player's own clicks use, and adds what the guide leaves out: the
protection prayer for the next orb to land, the offensive prayer for the weapon, the weapon itself, anglerfish and
brews at 60 hitpoints, restores at 35 prayer, ranging potions and anti-venom. It does nothing in a replay, a lesson or
manual stepping.

Measured to the kill on its own hitpoints and supplies, on seeds not used to work the rules out:

| Setup | Fights | Won | Avoidable hits |
| --- | --- | --- | --- |
| Max loadout (Twisted bow) | 56 | 56, in 167 ticks on average | None |
| Budget loadout (Scorching bow) | 56 | 56, in 206 ticks on average | None |
| Test loadout, from each phase choice, delve 8's acid or none | 72 | 72 | None |
| The same with the deepest starting acid | 72 | 72 | 1: a slam, 30, with no covered tile in reach |

"Avoidable" is a beam, trample, slam, shockwave, falling rock or larva blast. Acid and larvae reaching him took 1 to 7
at a time. A player who follows only the clicks and never prays takes none of the avoidable hits either.

## Not covered

- Other delves, and the special attacks and thralls a loadout may bring.
- Melee larvae in the burrow are left alone: going to one costs the time a run needs, and its heal is small.
- Acid is crossed when the way round costs more, for 3 to 7 a tick. A larva that reaches him costs 1 to 6.
- Whether players of the real fight stand on these tiles. The videos above would settle it.
