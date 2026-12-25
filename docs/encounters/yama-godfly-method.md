# The Godfly method (Yama phase 3, melee)

What the Yama Godfly Guide plugin (`src/encounters/yamaP3/godflyGuide.ts`) tells the player to do.
The method is RedEyeJedi's; the fight's own rules are in [yama-facts-spec.md](yama-facts-spec.md).

## Sources

- Video: <https://www.youtube.com/watch?v=jQhK99clzaA>, the explanation (0:48 to 6:57) and an unpaused
  run (from 14:10), read one frame a tick.
- Tiles: <https://pastebin.com/AXCGF6EW>, also in the app as the tile pack `yama_p3_godfly`.
- Wiki: <https://oldschool.runescape.wiki/w/Yama/Strategies>, the Godfly tab.

## Tiles

Yama covers x 29 to 33 and y 28 to 32.

| Tile | Use |
| --- | --- |
| 30, 33 | Hit spot |
| 30, 35 | Step-back, out of his melee range |
| 31, 32 | Inside his north edge: a click on him from here steps out to 31, 33 and hits |
| 32, 34 | Second dodge tile, and the early wave skip |
| 30, 34 | One back from the hit spot |
| 29, 33 | One west of the hit spot |

## Route

Ticks are when the step or hit happens, the click being made while the tick before shows. B is his beat.

- **Between crashes:** out on 30, 35 at B, in for hits 4 ticks apart, out again by the next beat.
- **Vertical fireballs first:** hit from 30, 33 on B+2; 31, 32 on B+5; hit from 31, 33 on B+6; 32, 34 on
  B+7; hit from 32, 33 on B+9 and B+12; out.
- **Horizontal fireballs first:** hit from 30, 33 on B+2; 30, 34 on B+5; hit from 30, 33 on B+8; 29, 33 on
  B+9; hit on B+11; out.
- **Early wave skip** (after the second crash: beats 39, 109, ...): 32, 34 on the beat, 32, 33 a tick
  later, 30, 33 the tick after that, going round the wave in a square. Always this way, with a hit from
  32, 33 when one is ready. Both steps are exact: a tick late on either and the wave hits.
- **The other waves** (beats 95, 116, ...): out on 30, 35 until B+1, then in through the middle for B+2.
- **Void flares:** from 30, 35 with the preset's staff, gauntlets and occult, then back to Yama.

Each fireball set explodes one tile beside the player, a perfect dodge with Mark of Darkness up, which
takes a tick off the attack cooldown. The hit ticks above count on it.

## How the guide applies it

It replans on every tick from the published state, so a late hit or a missed click moves the cues
rather than leaving them behind. Only the tiles of a burst (each set is aimed at where the player stood)
and of the early wave skip are fixed. A player off the route is sent round the hazards to the step-back tile first.

It shows the click due now filled in green and the next one outlined in yellow with the ticks left, up to
three together when they come on ticks in a row. "Wait" on the player's own tile means hold still: no
click is known yet, as on the tick before a burst shows which way it falls.

## Auto mode

An option under the plugin, off by default (`godflyAutoplay.ts`, `useGuideAutoplay.ts`). It makes the
guide's due click as each tick shows, through the handlers the player's own clicks use, and does what the
guide leaves to the player: Mark of Darkness, the protection prayer against each shot, and the Melee
loadout's switch for flares. Special attacks, potions and an offensive prayer it uses only under the contract
below. It needs the clock to run by itself, and does nothing in a replay or a lesson.

Its mouse is drawn (`GhostMouse.tsx`): it waits on the next cue, and marks each click in the tick it is made in.

## Glyphic Attenuation

An option under the plugin, off by default, has the guide and its auto mode work in that contract too. No
source gives the method's route there, so this one is the guide's own, planned by the simulator's rules:

- **The same:** his beats, and the crash bursts' tiles and dodges.
- **The waves:** all three come from the first cycle, and the second and third of each group a tick later
  than normal or two, each arm by itself. The square skip does not fit them.
- **The skip for those two** (beats 39 and 46, +70k): out for the beat on the marked tile, stand still, then
  one click on Yama, which walks straight in through the wave and hits. The tile is where the arms cross:
  30, 35 when both are on time or both late, 29, 35 or 31, 35 when one is. The step in is on B+4, or B+3 when
  both arms are on time. It is chosen for being easy, over a quicker route that steps in for a hit first and
  makes the fight about a tenth shorter. Of all the ways through in one step, none allows a click a tick late.
- **Tiles:** the tile marker preset `yama_p3_godfly_glyphic` marks every tile this route uses, and
  `yama_p3_godfly_glyphic_obligator` the Obligator's.
- **Flares:** the loadout's purging staff alone kills each in one cast with Mark of Darkness up, through the
  contract's damage bonus.

The fight is too long for the player's own hitpoints and prayer, so auto mode also prays Zeal (Piety where its
setting is off) and drinks the loadout's potions, none of which delays an attack:

- **A divine super combat** to start, which holds the levels for five minutes and costs 10 hitpoints.
- **A Saradomin brew** from 55 hitpoints, just after an attack, then **a super combat** three ticks later: the
  levels are back at 118 before the next attack. A click on Yama goes with a sip that would call off the attack.
- **Guthix rests** for chip damage from 90 hitpoints: 5 each, and they lower nothing.
- **Sanfew serums** for prayer and after each brew. Two brews in a row leave less than the 82 Magic that Dark
  Demonbane needs, and the flares then explode.

### The opening

Auto mode opens with both Elder maul specials full energy pays for, then changes to the loadout's own weapon.
Each that hits takes 35% off what is left of his Defence. They go out as he comes into reach and as soon as the
6-tick maul is ready again: ticks 2 and 8 from the usual start, 5 and 14 at the latest from any tile. The guide
plans for the weapon worn, so its clicks and the first crash's dodge need nothing special. In 240 fights both hit
in 56% and neither in 12%. It leaves the energy that comes back later alone.

### The gear

Prayer bonus adds damage under this contract, not accuracy. The loadouts are the best of every mix of
Inquisitor's, Torva and Sunfire armour with the usual capes, necklaces, boots and rings, scored on the
simulator's own damage at 118 with Zeal. Inquisitor's crush accuracy is worth more than either: the best mix
with a Sunfire piece does about 2% less, and with a Torva piece 3%.

It rests on 1.55% damage a point of prayer bonus, fitted at +44 and +46 alone. Should the bonus grow much faster
at the high end, Sunfire body and legs come out ahead. The simulator leaves the ammo slot out of its equipment
bonuses, so the blessing changes nothing there.

### With the Obligator

The contract's Obligator loadout. The guide goes by the weapon, worn or put away for the staff, and plans for
its 5-tick Thrust. The simulator starts it on the 3-tick Smash: auto mode changes that, a player has to.

- **Vertical fireballs first:** 29, 33 on B+5; 30, 34 on B+7; hit from 30, 33 on B+10; out. RedEyeJedi's own
  dodge is three clicks on ticks in a row, under Yama and out again, for a hit a 5-tick weapon is seldom ready
  for. This one is chosen for being easier: three clicks, none on ticks in a row. It costs about three hits in
  43, and auto mode took a median 861 ticks to win against 808 (40 fights each, unboosted in prayer gear).
- **Horizontal fireballs first:** the same tiles as with a 4-tick weapon. No other dodge hits more.
- **The rest,** wave skips included, is the same.

Auto mode wins in a median 225 ticks with it and 275 with the mace, with Zeal; 238 and 297 with Piety (60 fights
each). Without the maul specials it took 314 and 370, and 358 and 400. The Obligator is only for this contract: in the normal fight his phase 3
crush defence is +449, not +108, and nine Thrusts in ten do no damage. The guide still leads a player who
wears one there, but auto mode runs out of prayer long before the kill.

## Limits

- It is for the normal fight and Glyphic Attenuation, played as Player 1. As Player 2 the crash angles differ,
  and the guide only keeps the player clear of them.
- It cues no gear or prayer switches. It assumes a melee weapon is worn when Yama is clicked: with the
  staff still on, the click casts from range instead of stepping in.
- A walk already under way to a tile more than one tick off is not in the published state, so a cue given
  during it can come too late.
