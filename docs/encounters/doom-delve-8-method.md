# Doom of Mokhaiotl, delve 8: the guide's method

What the Doom Delve 8 Guide plugin (`src/encounters/doom/delveGuide.ts`) tells the player to do. The fight's own
rules are in [doom-facts-spec.md](doom-facts-spec.md) and [doom-policy.md](doom-policy.md).

## Sources, and what is the simulator's own

- **Jamzful's Doom guide**, the `#doom-guide` channel of his Discord, read on 25 December 2026 with its clips. The
  boulder tiles and the circuit of three runs are his. The channel's tile file is the Deep Delve pack, tile for tile
  (108 of 108). His text says when to click B1; which tile each run is drawn from, and where it ends, was read off
  still frames of his clips against those tiles, not stepped tick by tick.
- Wiki: <https://oldschool.runescape.wiki/w/Doom_of_Mokhaiotl/Strategies?oldid=15434940>. It states what to do:
  luring his runs onto rocks (Rockblock, Double Rockblock), praying again once the second rock has shattered, killing
  larvae near him in his shield, any hit restarting the burrow's charge, attacking the far volatile earth first and
  the near one second, a halberd or scythe for the punish, and not standing beside him.
- Neither gives ticks. Every tick below, and every tile the circuit does not name, was worked out on this simulator's
  engine and is **the simulator's own**.
- Tile packs by [Real Mango](https://www.youtube.com/watch?v=ULu5XC2weus) and
  [DefBigbeast](https://www.youtube.com/watch?v=J20rJ0w37tg) are in the app already. The videos were not read frame
  by frame, so nothing here is checked against them.

## Conventions

A click made while tick n shows acts on n + 1. Each of his hazards is judged on the tile the player ended the tick
before on, so to be clear of something on tick n, stand clear as n - 1 ends.

The guide plans the next 14 ticks afresh each tick, from the published state: Jamzful's circuit where he and the rocks
are where it needs them, and otherwise the general rules in the table further down.

## Jamzful's circuit

It starts with him in the middle, where he appears. Labels are the Deep Delve tiles'.

| Step | Player | What it does | On the engine |
| --- | --- | --- | --- |
| 1st boulder | On **B** (22, 47) as it shatters | Leaves a rock on B | The rock lands on the tile the player is on at T+6 |
| 2nd boulder | Clicks **B1** (28, 47) as the first shatters | Leaves a rock on B1 | Six tiles, so there on T+8; it shatters on T+9 |
| Punish | From B1, after both | Ends the melee charge | A halberd reaches him from there before the beam on T+16 |
| 1st dash | On **D1** (29 to 33, 43), then behind B1 on (27, 47) | He stops on (31, 47). B1 covers the player and the B rock | All five D1 tiles draw the same run |
| 2nd dash | On **D2** (26, 45 to 49), then toward D3 | He stops on the B rock, so the slam hits nobody | All five D2 tiles draw the same run |
| 3rd dash | On **D3** (19 to 25, 38), then behind any rock | He comes up in the side box, centred on (22, 34) | Or from (25, 40 to 42), (26, 43) and (27, 43) back toward the middle |

- (27, 47) draws the first run too. The guide still asks for D1, as he does, and uses the other tiles that draw the same
  run only when D1 is out of reach.
- From the side box B is out of a bow's range, so no boulder is taken there. If its rocks happen to stand, a run to D1
  still ends on the circuit; otherwise the general rules take over. So do they from the Burrow phase choice, which
  starts with no boulders thrown.
- The east side has a B and a D2 as well, but no B1. The clips use the west, and so does the guide.

### When to hit the second tree

His four patterns are four ways to see about the same moment. In his clips it comes roughly 13 to 16 ticks after the
trees appear; the guide attacks on S+16, for all four, and counts down to it.

| Attacks before the boulders | He says to hit the second tree |
| --- | --- |
| None | After dealing with all the prayers |
| One | When the boulders come out |
| Two | As the boulders explode |
| Three | As his shield opens before the slam, standing next to the tree |

## The general rules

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
| B: boulder here, B1: boulder here | Be on this tile as the boulder shatters |
| D1, D2, D3, Middle: lure | Jamzful's tile for this run |
| Lure on rock, Lure | Stand here for the eye; the first ends his run on a rock |
| Out of his way, Behind rock | Clear of the run, covered from the slam |
| 1st earth, 2nd earth, To 2nd earth, Under shield | The shockwaves, in order |
| Dodge | Off a falling rock's tiles |
| Off the acid | Before he appears |

It works from any of Practice's phase choices, which is the way to drill one part. It needs a Twisted or Scorching
bow, and says nothing without one. It leaves prayers, food and potions to the player.

## Learn mode

An option under the plugin, off by default (`delveLearn.ts`, `DoomLearnNote.tsx`). The guide says what to click next;
this teaches the fight, so that it can be played without the guide. The clicks fall into four patterns, each counted
from something the player sees, and a rock's prayers are a fifth that runs beside them. A count is the number shown as the click is made; it acts on the next.

| Pattern | Count from | Clicks |
| --- | --- | --- |
| Placing the rocks | He throws | 0 B, 5 B1, 8 off B1, 10 the halberd if he is charging |
| Later rock throws | He throws | 3 the halberd if he charges, 6 and 9 off the tile |
| Burrow | He burrows | 0 D1, 7 out of his way |
| | He slams | 0 the next run's tile, 3 out of his way |
| Trees and waves | The trees are up | 0 a far tree, 15 the near one, 19 under the shield; waves at 21, 23, 25, 27, 29 |
| Rock prayers | He throws | 9 the style he threw, 10 the other, 11 his, 13 the other, 14 his |

The six orbs land on 10 to 15. Both shatters, on 6 and 9, switch prayers off, so none clicked before 9 lasts. The
orb of 13 is the same style as the one before, so 12 is left alone: a click would switch its prayer off.

He charges after about three throws in five. B1 is clicked on 5, a tick before the shatter shows: on 6 it is a tick late.

Each pattern has its own help, kept between fights: the tiles and the words of the call; then its beat alone, as
"click" and "pray"; then nothing. Three right in a row take a level away and a miss gives one back. A miss brings the guide back for the rest of
that pattern, with the reason. The halberd counts as late 1 tick before the beam's, while a swing can still stop it.

### The call

The player is not shown counts but a call, a word a tick, to be said aloud (`delveCall.ts`): the click to make, or the
number since the last one, that click being 1. "Wait" is a beat a click would spoil. Every word is for the tick the
click is made on, not the one it acts on.

| Part | Call |
| --- | --- |
| His attacks | attack, 2, 3, pray |
| Placing the rocks, a magic one | B, 2, 3, 4, 5, B1, 2, 3, dodge, mage, range (+ hit), mage, wait, range, mage |
| Later throws | throw, 2, 3, (hit,) ... dodge, 2, 3, mage + dodge, range, mage, wait, range, mage |
| Burrow | D1, 2 to 7, hide; after each slam D2 or D3, 2, 3, hide |
| Trees, a rock thrown on 3 | tree, 2, 3, throw, 2 to 6, dodge, 2, 3, mage + dodge, range, mage, tree, range, mage, 2, shield |

Two clicks on one tick are named together, announced up to six ticks ahead and sounded twice ("Call beat"). The call
has the clicks a part needs. It leaves out the bow clicks between them, larvae, and orbs with no set tick, as in a run.

What counts as right:

- Right means what the engine makes of it: on B and B1 as the rocks shatter, a run drawn to the circuit's place from
  any tile that draws it, the swing and the second tree in time, and no beam, rock, trample, slam or wave taken.
- Not judged: prayers against single orbs, which come in no set order, larvae, and a burrow that is off the circuit, whose tiles depend on the rocks standing. That one
  is counted and shown. So is everything in auto mode, which learns nothing.
- Tile markers are the player's own and stay.
- Over 56 auto mode fights every pattern was found and none was judged wrong.

## Pattern book

"Open the pattern book" under the plugin (`DoomPatternBook.tsx`, `delvePatternBook.ts`). Six lessons: his attacks,
placing the rocks, later throws, the shield, the burrow, and the trees. Each has a map and a timeline to play, step or
halve in speed, with the call, what to see, where to stand, how long to wait and what to pray. "Test me" hides the clicks and
asks for the tile or the prayer.

The ticks are recorded from fights the guide plays on the engine, not drawn by hand. When the engine or the guide
changes them, `delvePatternBook.test.ts` fails. Check the lessons' words against the new ticks, then record again:

    npx vitest run src/encounters/doom/__tests__/delvePatternBook.test.ts -u

"Practice in the fight" starts a drill (`delveDrill.ts`), with Learn mode on and auto mode off. It repeats one part by
the restart and Practice's phase choices. Later throws and the burrow start from placing the rocks, which they need.
"Practice the circuit" repeats rocks, burrow and trees in a row. His standard attacks have no drill of their own.

## Auto mode

An option under the plugin, off by default (`delveAutoplay.ts`, `useGuideAutoplay.ts`). It makes the guide's due
click as each tick shows, through the handlers the player's own clicks use, and adds what the guide leaves out: the
protection prayer for the next orb, the offensive prayer for the weapon, the weapon itself, anglerfish and
brews at 60 hitpoints, restores at 35 prayer, ranging potions and anti-venom. It does nothing in a replay, a lesson or
manual stepping.

It prays as a player can. An orb is prayed against from two ticks before it lands, when it has been on screen for at
least half a second: his standard orb is not drawn until 55 cycles (1.1 s) after he attacks. Before a rock shatters it
leaves prayers alone, as the shatter would switch them off. The orbs of a rock are the exception: they land one a tick
from the tick after the second shatter, too fast to read one by one, but they alternate from the style the throw
showed. Its mouse moves to the prayer once the orb is seen and clicks as the next tick shows.

Clicks on tiles and targets are still made in the tick the guide first shows them. Holding back every one it had not
shown coming by a tick cost 68 avoidable hits and 4 deaths in 56 fights.

Its mouse is drawn (`GhostMouse.tsx`), waiting on the next cue when no prayer is due. That is what it clicks next only two times in
five: a larva, falling rocks or a new plan turn it to another target, in the tick it is clicked.

Measured to the kill on its own hitpoints and supplies. Half of the loadout fights are on seeds not used to work the
rules out; the rest include one that showed a fault, since fixed:

| Setup | Fights | Won | Avoidable hits |
| --- | --- | --- | --- |
| Max loadout (Twisted bow) | 112 | 112, in 168 ticks on average | None |
| Budget loadout (Scorching bow) | 112 | 112, in 222 ticks on average | None |
| Test loadout, from each phase choice, with no, delve 8's and the deepest starting acid | 144 | 144 | None |

A later run of 112 fights on other seeds, half with the deepest starting acid, won 111 with one avoidable hit. In seed
129 larvae kept reaching him until their leaks, up to 23 each, killed the player; in seed 167 a slam landed. Both
happen the same with the earlier prayer timing, and are open.

The first three runs were Jamzful's circuit in 221 of the 224 loadout fights. Before it, on the same first 112 fights, the
guide chose its own tiles and took 167 and 206 ticks: the circuit costs the Max loadout 4 ticks and the Budget one 19.

"Avoidable" is a beam, trample, slam, shockwave, falling rock or larva blast. Acid and larvae reaching him took 1 to 7
at a time. A player who follows only the clicks and never prays takes none of the avoidable hits either.

## Not covered

- Other delves, and the special attacks and thralls a loadout may bring.
- Melee larvae in the burrow are left alone: going to one costs the time a run needs, and its heal is small.
- Acid is crossed when the way round costs more, for 3 to 7 a tick. A larva that reaches him costs 1 to 6.
- Killing him as the burrow ends, or as the second tree is hit, for the orbs; the melee punish through acid; the 3-tick
  Twisted bow on larvae. Jamzful's guide has clips of each.
