# The Nylocas: where every one walks

Normal Mode, live game: all 120 wave Nylocas of waves 1-31. 85 go to a pillar and 35 are aggressive. The waves
themselves are in [nylocas-facts-spec.md](nylocas-facts-spec.md).

## Evidence

Read by eye off [Blert's](https://blert.io) public replay page, tick by tick, on 2026-12-25. No event data was fetched, as its
`robots.txt` closes `/api/`.

| Room | Team | Read |
| --- | --- | --- |
| [bfeab6b7](https://blert.io/raids/tob/bfeab6b7-cacf-45d6-9bc0-935a2b7d416d/nylocas) | Trio | Age 12 of every wave |
| [ee289ce0](https://blert.io/raids/tob/ee289ce0-6f3e-4e53-b27e-56946c5fec5c/nylocas) | Trio | Age 11 of most waves |
| [bf750746](https://blert.io/raids/tob/bf750746-5ac9-45e4-bd0f-135bd469b777/nylocas) | Solo | Ages 11-12 of most waves |
| [68136ff4](https://blert.io/raids/tob/68136ff4-6e79-4240-90fa-8c7bd30bf454/nylocas) | Solo | Waves 4, 5, 6 and 31 |
| [18f86e73](https://blert.io/raids/tob/18f86e73-74dc-435f-aa67-68c2895dcfbd/nylocas) | Solo | Waves 11 and 31 |

- **Pillars.** Each one's was seen in at least one room, many in one only. No two rooms disagreed.
  [Blert's guide](https://blert.io/guides/tob/nylocas/mechanics) says the pillar is the same every time.
- **Tiles.** A rule fitted to the replays. The tiles it is tested against are in
  `src/encounters/nylocas/__tests__/replayWalks.fixture.ts`; the rest of the routes below follow from the rule.
- **Trio or solo.** The solo rooms fill gaps, on the assumption that team size does not change the walks.

The replay draws the room turned round: south is at the top and east is on the left.

## The room

Local tiles; add (3264, 4224) for world coordinates. A big is named by its south-west tile.

| Pillar | Blocked | Walked toward | Smalls stop at | Bigs stop at |
| --- | --- | --- | --- | --- |
| NW | x 26-27, y 29-30 | (26, 30) | (26, 28), (27, 28), (28, 29), (28, 30) | (26, 27), (27, 27), (28, 28), (28, 29) |
| NE | x 36-37, y 29-30 | (37, 30) | (37, 28), (36, 28), (35, 29), (35, 30) | (36, 27), (35, 27), (34, 28), (34, 29) |
| SW | x 26-27, y 19-20 | (26, 19) | (26, 21), (27, 21), (28, 20), (28, 19) | (26, 21), (27, 21), (28, 20), (28, 19) |
| SE | x 36-37, y 19-20 | (37, 19) | (37, 21), (36, 21), (35, 20), (35, 19) | (36, 21), (35, 21), (34, 20), (34, 19) |

## The walking rule

1. **Age 0** is the spawn tick. From age 1 it walks one tile a tick.
2. **Lane.** Straight down it, whatever its pillar, until its own tile is on the floor: age 9 in the east and west, 10 in the
   south.
3. **Turn.** On the next tick a pillar one steps toward its pillar's middle: diagonally until it is level with it, then
   straight. A big lines up with the last tile its 2 by 2 fits on.
4. **Stop** against the pillar.
5. **Taken tile.** One that finds its last tile taken goes to the nearest free one. 10 W north went to (27, 28) with an 8 on
   (26, 28), 25 E big to (35, 21) and 26 E big to (35, 27).
6. **Aggressive ones** walk the lane the same way, stand for a tick on reaching the floor, then go for a player. 12 E north
   was one tile in at age 11.

A single small spawns on its lane's first tile in an odd wave and on its second in an even one. East bigs spawn at (45, 24), but
30 E at (46, 24).

Not settled: where splits go, how far aggressive ones attack from and whom they pick, what happens once all of a pillar's
tiles are taken, and whether one walks around another in its way. 10 S west once did, by (30, 20). The simulator's choices are in
[nylocas-open-questions.md](nylocas-open-questions.md).

## Routes

`age:x,y` from age 8 to where it stops, with no tile taken.

| From | To | Tiles | Waves |
| --- | --- | --- | --- |
| east big (45, 24) | NE | 8:37,24 9:36,25 10:36,26 11:36,27 | 10 E S, 17 E, 20 E, 23 E, 26 E |
| east big (45, 24) | NW | 8:37,24 9:36,25 10:35,26 11:34,27 12:33,28 13:32,29 14:31,29 15:30,29 16:29,29 17:28,29 | 18 E |
| east big (45, 24) | SE | 8:37,24 9:36,23 10:36,22 11:36,21 | 6 E, 25 E, 27 E |
| east small (46, 24) | NE | 8:38,24 9:37,24 10:37,25 11:37,26 12:37,27 13:37,28 | 4 E, 11 E S, 12 E S, 15 E S, 16 E |
| east small (46, 24) | SE | 8:38,24 9:37,24 10:37,23 11:37,22 12:37,21 | 2 E, 8 E, 28 E S, 31 E S |
| east small (46, 25) | NE | 8:38,25 9:37,25 10:37,26 11:37,27 12:37,28 | 5 E, 21 E N, 28 E N, 29 E N, 31 E N |
| east small (46, 25) | NW | 8:38,25 9:37,25 10:36,26 11:35,27 12:34,28 13:33,29 14:32,30 15:31,30 16:30,30 17:29,30 18:28,30 | 1 E, 7 E, 9 E |
| south big (31, 9) | SE | 8:31,17 9:31,18 10:31,19 11:32,19 12:33,19 13:34,19 | 17 S, 19 S, 29 S |
| south big (31, 9) | SW | 8:31,17 9:31,18 10:31,19 11:30,19 12:29,19 13:28,19 | 4 S, 12 S, 15 S, 18 S, 25 S, 26 S |
| south small (31, 9) | NW | 8:31,17 9:31,18 10:31,19 11:30,20 12:29,21 13:28,22 14:27,23 15:26,24 16:26,25 17:26,26 18:26,27 19:26,28 | 6 S, 8 S |
| south small (31, 9) | SW | 8:31,17 9:31,18 10:31,19 11:30,19 12:29,19 13:28,19 | 10 S W, 11 S W, 13 S W, 14 S W, 16 S, 22 S W, 28 S W, 30 S W, 31 S W |
| south small (32, 9) | NE | 8:32,17 9:32,18 10:32,19 11:33,20 12:34,21 13:35,22 14:36,23 15:37,24 16:37,25 17:37,26 18:37,27 19:37,28 | 1 S, 7 S E |
| south small (32, 9) | SE | 8:32,17 9:32,18 10:32,19 11:33,19 12:34,19 13:35,19 | 3 S, 5 S, 10 S E, 11 S E, 13 S E, 14 S E, 21 S E, 22 S E, 28 S E, 30 S E, 31 S E |
| west big (17, 24) | NE | 8:25,24 9:26,24 10:27,25 11:28,26 12:29,27 13:30,28 14:31,29 15:32,29 16:33,29 17:34,29 | 19 W |
| west big (17, 24) | NW | 8:25,24 9:26,24 10:26,25 11:26,26 12:26,27 | 20 W, 27 W |
| west big (17, 24) | SW | 8:25,24 9:26,24 10:26,23 11:26,22 12:26,21 | 5 W, 17 W, 22 W, 30 W |
| west small (17, 24) | NE | 8:25,24 9:26,24 10:27,25 11:28,26 12:29,27 13:30,28 14:31,29 15:32,30 16:33,30 17:34,30 18:35,30 | 3 W, 9 W S |
| west small (17, 24) | SW | 8:25,24 9:26,24 10:26,23 11:26,22 12:26,21 | 21 W S, 23 W S, 29 W S, 31 W S |
| west small (17, 25) | NE | 8:25,25 9:26,25 10:27,26 11:28,27 12:29,28 13:30,29 14:31,30 15:32,30 16:33,30 17:34,30 18:35,30 | 2 W, 6 W |
| west small (17, 25) | NW | 8:25,25 9:26,25 10:26,26 11:26,27 12:26,28 | 4 W, 10 W N, 12 W N, 13 W N, 14 W N, 15 W N, 16 W, 21 W N, 23 W N, 28 W N, 31 W N |

## Wave by wave

Pairs: north and south in the east (N, S), east and west in the south (E, W), south and north in the west (S, N). `a>b>c`
flickers. "Player" is an aggressive one.

| Wave | East | South | West |
| --- | --- | --- | --- |
| 1 | melee: **NW** | mage: **NE** | range: player |
| 2 | range: **SE** | melee: player | mage: **NE** |
| 3 | mage: player | range: **SE** | melee: **NE** |
| 4 | melee: **NE** | big mage: **SW** | range: **NW** |
| 5 | mage: **NE** | melee: **SE** | big range: **SW** |
| 6 | big melee: **SE** | range: **NW** | mage: **NE** |
| 7 | melee: **NW** | E mage: **NE**<br>W big range: player | - |
| 8 | range: **SE** | melee: **NW** | big mage: player |
| 9 | mage: **NW** | - | S melee: **NE**<br>N big range: player |
| 10 | N range: player<br>S big range: **NE** | E range: **SE**<br>W range: **SW** | S range: player<br>N range: **NW** |
| 11 | N mage: player<br>S mage: **NE** | E mage: **SE**<br>W mage: **SW** | big mage: player |
| 12 | N melee: player<br>S melee: **NE** | big melee: **SW** | S melee: player<br>N melee: **NW** |
| 13 | big melee: player | E range: **SE**<br>W melee: **SW** | S mage: player<br>N range: **NW** |
| 14 | big range: player | E mage: **SE**<br>W range: **SW** | S melee: player<br>N mage: **NW** |
| 15 | N mage: player<br>S range: **NE** | big mage: **SW** | S range: player<br>N melee: **NW** |
| 16 | mage>melee>range: **NE** | melee>mage>range: **SW** | range>mage>range: **NW** |
| 17 | big mage>melee>mage: **NE** | big mage>melee>mage: **SE** | big mage>melee>mage: **SW** |
| 18 | big range>mage>range: **NW** | big range>mage>range: **SW** | big range>mage>range: player |
| 19 | big mage>melee>mage: player | big mage>melee>mage: **SE** | big mage>melee>mage: **NE** |
| 20 | big melee>range>melee: **NE** | big mage>range>melee: player | big melee>range>melee: **NW** |
| 21 | N range>melee>range: **NE**<br>S range>melee>range: player | E melee>mage>melee: **SE**<br>W melee>range>melee: player | S mage>melee>range: **SW**<br>N mage>range>mage: **NW** |
| 22 | big mage>range>melee: player | E range>mage>melee: **SE**<br>W mage>range>melee: **SW** | big melee>range>melee: **SW** |
| 23 | big mage>range>melee: **NE** | big range>mage>melee: player | S range>mage>range: **SW**<br>N mage>range>melee: **NW** |
| 24 | big melee: player | big mage: player | big range>mage>melee: player |
| 25 | big mage>melee>mage: **SE** | big range: **SW** | big melee: player |
| 26 | big mage: **NE** | big melee>mage>melee: **SW** | big mage: player |
| 27 | big mage>melee>mage: **SE** | big melee>mage>range: player | big mage: **NW** |
| 28 | N mage>melee>mage: **NE**<br>S range>mage>melee: **SE** | E melee>range>melee: **SE**<br>W mage>melee>range: **SW** | S range>melee>mage: player<br>N melee>mage>melee: **NW** |
| 29 | N mage>range>melee: **NE**<br>S range>melee>mage: player | big melee: **SE** | S range>melee>range: **SW**<br>N melee>range>mage: player |
| 30 | big mage: player | E melee>range>melee: **SE**<br>W mage>range>melee: **SW** | big range>melee>range: **SW** |
| 31 | N mage>range>mage: **NE**<br>S range>melee>range: **SE** | E melee>mage>range: **SE**<br>W mage>melee>range: **SW** | S range>mage>range: **SW**<br>N melee>range>mage: **NW** |
