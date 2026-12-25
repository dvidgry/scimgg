# Tumeken's shadow on the Mage Hand: 12:0 and 8:1 (Great Olm)

What the Olm Guide plugin (`src/encounters/greatOlm/shadowGuide.ts`) tells the player to do on the Mage Hand:
12:0 with Olm on the west wall, 8:1 with him on the east. The scythe's 3:1 on the Melee Hand follows it, in
[olm-scythe-method.md](olm-scythe-method.md), and how to get back into his cycle is the same for both.

## Sources

- Names and walls: <https://oldschool.runescape.wiki/w/Chambers_of_Xeric/Strategies#Great_Olm>, read through
  a summary, December 2026. The numbers count attacks dealt for each taken: 12:0 when he appears to the west,
  8:1 as the only option to the east. It has the player switch to Longrange at set points.
- The tiles and ticks are the simulator's own, found by solving his cycle by its rules. They agree with the
  wiki on the walls: West has a loop with no attack at the weapon's full speed, and East has none. They need no
  Longrange. No video of the method was watched, so a community route may differ.
- Unexplained: the RuneLite pack "5 Tick Mage" marks 38, 48, walkable only with Olm West, as "1 - LR - TANK".

## Before the loop

- Wear the shadow and set it to **Accurate** in the Combat Options tab. The simulator starts it on Longrange,
  which reaches two tiles further, so a click on the hand no longer pulls the player the way the loop needs.
- The hand must be up. In phases 1 and 2 it comes first, as the Melee Hand can clench until it is down.

## How it works

The shadow attacks every 5 ticks from up to 8 tiles. The loop's tiles are out of its range or at the edge: a
click on the hand from there pulls the player two tiles a tick until they are in range, and they fire. So one
click both attacks and starts the way back. Each run ends out of his sight as he looks, so he turns instead of
acting. A hit that lands on the Mage Hand since his last step turns him back toward it.

## 12:0, Olm West

Tiles: 31, 50; 35, 44; 31, 48. It repeats every 20 ticks. +0 is the tick he turns to face the Melee Hand with
the player on 31, 50. A click is made on the tick shown, for the next to act on.

| Tick | Click | What it does |
| --- | --- | --- |
| +0 | The hand | Pulls to 31, 48 and hits |
| +1 | 35, 44 | Out of his sight |
| +3 | The hand | Pulls to 33, 42. Hits on +5 |
| +6 | 31, 48 | Out of his sight |
| +9 | The hand | Hits on +10 |
| +11 | 31, 50 | Out of his sight |
| +12 | The hand | Pulls to 31, 48 |
| +13 | 35, 44 | Out of his sight |
| +15 | The hand | Pulls to 33, 42 and hits |
| +16 | 31, 48 | Out of his sight |
| +19 | 31, 50 | Then +0 again |

He never attacks, so he never casts a Flame Wall either: it is the same loop for every element.

## 8:1, Olm East

Tiles: 28, 38; 31, 38; 28, 50. Run between the two ends, clicking the hand each time the weapon is ready:

- From 28, 38 or 31, 38 it pulls north into range, and from 28, 50 east.
- Hitting on every fifth tick, no loop here keeps out of his sight throughout. The guide's takes one attack in
  about 56 ticks and is 112 ticks long, so follow the clicks rather than learning it.
- That attack is taken where he cannot cast a Flame Wall, so it too is one loop for every element.

The tile marker preset `great_olm_shadow` ("Shadow") marks both walls' tiles.

## How the guide applies it

- `floorPlanner.ts` solves the best way on from every floor tile: what the player is doing, his facing, his next
  step, what he owes and the weapon's cooldown. It uses the game's own paths and pull. The guide replans each
  tick, so a splash, a slip or a late click needs no script.
- `guidePlan.ts` finds the way through whatever is on the floor, and writes the words for getting back in.
- With the shadow carried but not worn, or on Longrange, it says so in place of the clicks. In phase 3, where
  either hand can come first, the weapon worn chooses the method.

## Measured in the simulator

Following the cues in the Max (Shadow) magic gear, per 64 ticks (four of his cycles), every element:

| | West hits | West attacks | East hits | East attacks | Specials |
| --- | --- | --- | --- | --- | --- |
| Every click on time | 12.0 | 0 | 11.6 | 0.5 | 0 |
| 10% late | 12.0 | 2.1 to 2.3 | 11.3 to 11.5 | 2.0 to 2.1 | 0.2 to 0.5 |
| 25% late | 11.3 | 4.5 to 4.6 | 10.6 to 11.0 | 4.3 to 5.1 | 1.1 to 1.6 |

About one attack in ten is a splash.

## Auto mode

On the Mage Hand it wears the loadout's magic gear and the shadow, sets Accurate and prays Augury. Once the hand
is down it changes back to the melee gear and plays the scythe's part. On the Max (Shadow) loadout with its own
hitpoints and supplies, over 60 fights of phase 2, it killed both hands every time, in a median 203 to 206
ticks, with no special cast while the Mage Hand was up. In phase 1 it starts once the player is through the
barrier.
