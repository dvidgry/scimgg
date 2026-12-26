# The Nylocas (Theatre of Blood): facts

Normal Mode, trio. What the evidence shows, and where from. What it does not settle is in
[nylocas-open-questions.md](nylocas-open-questions.md). Who hits what is in
[nylocas-trio-method.md](nylocas-trio-method.md).

Sources:

- **Wiki**: OSRS Wiki, [Nylocas waves](https://oldschool.runescape.wiki/w/Theatre_of_Blood/Strategies/Nylocas),
  [Strategies](https://oldschool.runescape.wiki/w/Theatre_of_Blood/Strategies#The_Nylocas) and the monster pages, read 2026-12-25.
- **Blert plugin**: [blert-io/plugin](https://github.com/blert-io/plugin) (MIT) at
  `aa1a94d624c4079e68379f56b57a67e1a2f0c8a1`, `challenges/tob/rooms/nylocas/`. It identifies live waves from these
  values, so they describe what the client sees.
- **Blert guide**: [Nylocas Room Mechanics](https://blert.io/guides/tob/nylocas/mechanics) and
  [Trio Waves](https://blert.io/guides/tob/nylocas/trio), articles read 2026-12-25. Blert's own code has no license and
  was not read. Its `robots.txt` closes `/api/` to automated clients, so no event data was fetched.
- **Chart**: the spawn and natural stall chart in Menace's "Trio Melee DPS Nylo Waves" document, read by eye.
- **V252** and **V255**: the melee example videos linked in Menace's melee-nylos channel,
  [252](https://streamable.com/tho7z4) and [255](https://www.youtube.com/watch?v=hYPGhahAl0c). Single frames were read
  at chosen ticks from the room timer in the picture; neither was watched through. Good to about a tick.
- **B255**: a trio room with the boss at 2:55.2, watched in [Blert's replay](https://blert.io/raids/tob/bfeab6b7-cacf-45d6-9bc0-935a2b7d416d/nylocas)
  on 2026-12-25, ticks 166-193. It and four more rooms were read for the walks: [nylocas-pathing.md](nylocas-pathing.md).
- **Cache**: the pinned cache (OpenRS2 2772).

## Room

- Map square (51, 66), region 13122. Its terrain is in the pinned cache.
- Floor, local tiles: x 26-37, y 19-30, less a 2 by 2 notch in each corner for a pillar (the cache's blocked tiles).
- Three lanes: east, south, west. Four pillars (Supports).
- The wall on both sides of each gate stops shots: x 25 and 38 at y 21-23 and 26-28, and y 18 at x 28-30 and 33-35. The gates' own
  tiles, y 24-25 and x 31-32, do not, nor do the pillars (cache). So a Nylocas in a lane can be hit only from about square in front
  of its gate: 5 W big on spawning, by an Ayak, only from the two tiles touching the gate, where Menace has you stand.
- Lane spawn tiles, world coordinates (Blert plugin, `SpawnType.java`):

| Lane | Tiles |
| --- | --- |
| East | north (3310, 4249), south (3310, 4248); bigs at (3309, 4248), but 30 E at (3310, 4248) (replays) |
| South | west (3295, 4233), east (3296, 4233) |
| West | north (3281, 4249), south (3281, 4248) |

## Nylocas

| Style | Small | Big | Small aggressive | Big aggressive |
| --- | --- | --- | --- | --- |
| Melee, Ischyros | 8342 | 8345 | 8348 | 8351 |
| Ranged, Toxobolos | 8343 | 8346 | 8349 | 8352 |
| Magic, Hagios | 8344 | 8347 | 8350 | 8353 |

(Wiki and cache.) Idle/walk sequences: Ischyros 8002/8003, Toxobolos 7993/7997, Hagios 7988/7987 (cache).

- Trio hitpoints: small 8, big 16. Sizes 1 and 2. Attack speed 3. Max hit 17 small, 24 big. (Wiki)
- Only the matching style damages one. A player who hits with the wrong style can no longer damage that Nylocas. (Wiki)
- A killed big leaves two smalls of any style. (Wiki) Relative to the big's south-west tile, splits appear at
  (-1,0), (0,0), (1,0), (0,1), (1,1) or (2,1), on the tick the big is removed. (Blert plugin, `Nylo.java`)
- They explode after 52 ticks alive, splits included (Blert guide), for up to 18 (small) or 21 (big) (Wiki).
- Each split's style is random. Splits are never aggressive. (Blert guide)
- Each wave Nylocas goes to the same pillar every time; which, and how it walks there, is in
  [nylocas-pathing.md](nylocas-pathing.md). When its pillar falls it attacks players. (Blert guide)
- Most attack the pillars; aggressive ones attack the team. A falling pillar deals up to 50 to everyone; losing all
  four kills the team. (Wiki)
- From wave 16 some flicker: they change style after passing the lane's halfway point, hold it for 2 ticks, then take
  their final style (Blert guide). An attack made just before a change still counts (Wiki).
- Counting the spawn tick as age 0, the middle style shows at ages 5 and 6 and the final style from age 7. V255: wave 22 S
  smalls (first style at tick 180, middle at 181-182, final at 183) and wave 19 S and W bigs (middle at 145-146, final
  at 147). V252 agrees for wave 22 at 180 and 183. The east lane was not checked.
- Smalls and bigs reach the edge of the room at about age 10 (V255: waves 13, 24, 25).

Removal, where t is the tick hitpoints reach 0 (Blert guide, Appendix C):

| Size | Cause | Removed |
| --- | --- | --- |
| Small | Killed | t+2 |
| Big | Killed, standing still | t+6 |
| Big | Killed, walking | t+7 |
| Small | Explosion | lifetime tick 53 |
| Big | Explosion | lifetime tick 56; its splits spawn then |

## Wave timing

- Every spawn check is on a 4-tick cycle. At the cap or above, the wave waits another 4 ticks (a stall).
- The first wave spawns on the second cycle after the room starts: tick 4 at best.
- The cap is 12, and 24 once wave 20 has spawned. Every Nylocas counts as 1, from spawn until it is *removed*, not
  until it dies. (Blert guide)
- The boss spawns at the start of the 5th cycle after the last removal. (Blert guide)
- Ticks from each wave to the earliest the next can spawn (Blert plugin, `NATURAL_STALLS`;
  Blert guide, Appendix B):

| After wave | Ticks |
| --- | --- |
| 1, 2, 3, 4, 6, 8, 16, 26, 28, 29, 30 | 4 |
| 10-15, 18, 21, 23, 24, 25, 27 | 8 |
| 7, 9, 17, 19, 22 | 12 |
| 5, 20 | 16 |

The chart agrees on every gap but one: it draws 16 ticks after wave 9. 12 is right: with it wave 22 falls on tick 176,
the 1:45.6 the Blert guide gives, and wave 20 on tick 152, the 1:31.2 of a recorded trio run without early stalls.

Stalls in the videos, alive against the cap of 24, and what they lead to:

| | V252 | V255 |
| --- | --- | --- |
| Stalls | 29 (25), 30 (24) | 29 (31, 30, 27, 25) |
| Wave 31 | 2:26.4, tick 244 | 2:31.2, tick 252 |
| Room clear | 2:42.6 | not read |

Wave 31 falls on tick 236 plus 4 for each stall in both, as the table above predicts.

## Waves

Capitals are bigs, `*` is aggressive, `a>b>c` flickers. Two in a lane are listed north then south (east lane),
east then west (south lane), south then north (west lane), as the chart does.

| Wave | East | South | West |
| --- | --- | --- | --- |
| 1 | melee | mage | range* |
| 2 | range | melee* | mage |
| 3 | mage* | range | melee |
| 4 | melee | MAGE | range |
| 5 | mage | melee | RANGE |
| 6 | MELEE | range | mage |
| 7 | melee | mage + RANGE* | - |
| 8 | range | melee | MAGE* |
| 9 | mage | - | melee + RANGE* |
| 10 | range* + RANGE | range + range | range* + range |
| 11 | mage* + mage | mage + mage | MAGE* |
| 12 | melee* + melee | MELEE | melee* + melee |
| 13 | MELEE* | range + melee | mage* + range |
| 14 | RANGE* | mage + range | melee* + mage |
| 15 | mage* + range | MAGE | range* + melee |
| 16 | mage>melee>range | melee>mage>range | range>mage>range |
| 17 | MAGE>MELEE>MAGE | MAGE>MELEE>MAGE | MAGE>MELEE>MAGE |
| 18 | RANGE>MAGE>RANGE | RANGE>MAGE>RANGE | RANGE>MAGE>RANGE* |
| 19 | MAGE>MELEE>MAGE* | MAGE>MELEE>MAGE | MAGE>MELEE>MAGE |
| 20 | MELEE>RANGE>MELEE | MAGE>RANGE>MELEE* | MELEE>RANGE>MELEE |
| 21 | range>melee>range + range>melee>range* | melee>mage>melee + melee>range>melee* | mage>melee>range + mage>range>mage |
| 22 | MAGE>RANGE>MELEE* | range>mage>melee + mage>range>melee | MELEE>RANGE>MELEE |
| 23 | MAGE>RANGE>MELEE | RANGE>MAGE>MELEE* | range>mage>range + mage>range>melee |
| 24 | MELEE* | MAGE* | RANGE>MAGE>MELEE* |
| 25 | MAGE>MELEE>MAGE | RANGE | MELEE* |
| 26 | MAGE | MELEE>MAGE>MELEE | MAGE* |
| 27 | MAGE>MELEE>MAGE | MELEE>MAGE>RANGE* | MAGE |
| 28 | mage>melee>mage + range>mage>melee | melee>range>melee + mage>melee>range | range>melee>mage* + melee>mage>melee |
| 29 | mage>range>melee + range>melee>mage* | MELEE | range>melee>range + melee>range>mage* |
| 30 | MAGE* | melee>range>melee + mage>range>melee | RANGE>MELEE>RANGE |
| 31 | mage>range>mage + range>melee>range | melee>mage>range + mage>melee>range | range>mage>range + melee>range>mage |

The Blert guide's Appendix A, read by eye, agrees with every row. The other sources differ in three places:

- **Wave 7 east**: the wiki and chart say big. The Blert guide, its plugin and Menace say small.
- **Wave 9 west**: the plugin's key has only the big. Every other source has the small melee too.
- **Wave 11 east**: the chart draws one of the two as a big. Every other source has two smalls.
