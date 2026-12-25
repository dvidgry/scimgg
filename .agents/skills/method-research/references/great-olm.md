# Great Olm: brief for method work

A starting point, not a source. Rules are in
[`great-olm-facts-spec.md`](../../../../docs/encounters/great-olm-facts-spec.md) (section "4-Tick
Cycle & Head Turning") and
[`great-olm-open-questions.md`](../../../../docs/encounters/great-olm-open-questions.md); check them,
and the code, before relying on a line here.

## The wanted methods, and where each stands

Player attacks first: 3:1 is three attacks dealt for one taken.

| Method | Hand and weapon | In the repo | Missing |
| --- | --- | --- | --- |
| 3:1 | Melee hand, scythe (5 ticks) | Tiles in the Standard packs; the scythe in the Max (Shadow) loadout; the 4-tick 4:1 played in `soloMethods.test.ts`; a simulator-found loop, [below](#31-found-so-far) | The community's own ticks and flame skip, West, P2 and P3 |
| 12:0 | Mage hand, Tumeken's shadow (5 ticks) | Tiles in the `great_olm_shadow` preset; a head-turn test | A table and test that deal 12 and take 0: the current test casts twice per 16 ticks |
| 8:1 | Mage hand, Tumeken's shadow | As 12:0 | As 12:0: the current test casts twice per 16 ticks |

- The [wiki](https://oldschool.runescape.wiki/w/Chambers_of_Xeric/Strategies#Great_Olm) (read
  December 2026) names all three but gives no tiles or ticks for them. It says the scythe usually beats the
  lance despite 3:1, and that 12:0 and 8:1 depend on switching to longrange at set times. It says
  nothing on getting back into a cycle.
- The wiki's [Perfect Olm (Solo)](https://oldschool.runescape.wiki/w/Perfect_Olm_(Solo)) has the eight
  numbered safespots with their coordinates and which way each forces the head, but no ticks and no
  fixes. Its spots 3 and 6 (28, 46 and 37, 42) are one tile off the repo's Mage Back tiles.
- **Open conflict: which wall.** The wiki gives 12:0 for Olm appearing to the *west* and 8:1 to the
  *east*. The repo has 12:0 with Olm *East* (alcove 27, 40) and 8:1 with Olm *West* (alcove 38, 48).
  Settle it before teaching either; do not assume one is a typo.
- Videos not yet watched, so nothing here rests on them. For 3:1: `5d_tTwsGhxk`, `3q4U2Ux2rnU` and
  above all `jyLEqjElFDQ`, whose chapters include a flame skip and fixes for a bad rotation: the best
  lead for cycle recovery. For Shadow: `oY2DerlrdsE`, the 5 Tick Mage pack's.

## The cycle, in one place

Olm acts every 4 ticks: `AUTO_1`, `NULL`, `AUTO_2`, `SPECIAL`. On each he looks at the tile the
player ended the *previous* tick on.

- **Player outside his view:** he turns instead of acting. The auto or special is skipped. A skipped
  auto is owed on the next step; a skipped special is gone, and the rotation still moves on.
- **Inside his view on an auto step:** he attacks and does not turn.
- **Inside his view on a free step** (a `NULL` or `SPECIAL` with no auto owed): a due special fires,
  then a claw hit or standing near the center can turn him.

With `s` = tiles from the center row (y 44), negative on the Mage side: he sees `s <= 0` facing left,
`-5..5` facing middle, `s >= 0` facing right. On the Mage Hand, whether a turn goes one step or two depends on a
*landed* hit since his last step, so a splash changes the route. With that hand dead, as in 3:1 and 4:1,
the turn out of facing right does not depend on it.

## What decides the next step

| Needed | Published in `GreatOlmPublicState`? |
| --- | --- |
| Facing, cycle step, auto owed, next special | Yes: `headDirection`, `cycleStep`, `shiftedAuto`, `specialIndex` |
| Clench, cripple, phase, wall, hazards | Yes |
| Ticks to his next step | No: private `headActionTimer` |
| Landed claw hits since his last step | No: private `leftSideHit` (the **Right** Claw, Mage Hand) and `rightSideHit` (the **Left** Claw, Melee Hand) |

A guide needs the last two. Publish them as neutral facts from the encounter, with a test, and check
the replay rules in `AGENTS.md`. Do not re-derive them in the guide: two copies of a rule drift apart.
`cycleStep` is the step **to come**.

## Specials

Crystal Burst, Lightning, Teleport Portal, in order; P3 has its own list. Each needs an answer for
"I saw it, so I am here in the cycle, so I do this", built with
[cycle-recovery](../../cycle-recovery/SKILL.md). A clenched Left Claw casts nothing, and a clench
holds the rotation on the same special and the claw step with it, so handle it as its own case. It cannot start
once the Mage Hand is dead; that hand dying makes the Left Claw grip instead, which can also shift the cycle.

Skipped specials still use up their turn, so which special goes off depends on the loop. To test one by
name, slip in the loop where it is due.

## Flame Wall

Test every method with `olmElement` set to acid, crystal **and** flame. A Flame Wall pens the player in
and breaks a loop that is perfect on the other two. It replaces an attack he makes with the player in
view, so take that attack where `canSpawnOlmFlameWallAt` is false: facing right on the East wall, row 44
or rows 35 and below; facing middle, row 39 or 49. The 4:1 pack's East "Flame Skip" tile, 36, 36, does
not pass that check; whether the pack or the simulator is right is open.

## 3:1, found so far

The simulator's own route: no community source has been read for its ticks. East wall, Mage Hand dead,
all on column 37. +0 is the tick he turns to face right; ticks are when the click acts.

| Tick | Click | Result |
| --- | --- | --- |
| +1 | Melee hand | From 37, 37; hit on +2 |
| +3 | 37, 35 | Takes his one attack on +4, where no Flame Wall can be cast |
| +5 | Melee hand | Hit on +7 from 37, 37 |
| +8 | 37, 45 | There by +11; on +12 he turns to the middle |
| +12 | Melee hand | Dragged to 37, 41; hit on +13 |
| +14 | 37, 37 | There by +15; on +16 he turns right again, skipping his special |

180 runs of 6 loops (60 seeds, each element), started from "Start 4:1" in P1 with infinite health and
stamina: 3 hits, 1 attack taken and 0 specials every loop. Without the step to row 35 half the flame runs
broke. The clicks on +8, +12 and +14 allow no lateness.

One fix, 90 runs of 90: Crystal Burst went off and he **faces the middle** (the +14 click was late).
Melee hand, then 36, 39 on +3, 37, 37 on +4, melee hand on +5, and on from +8. If he **faces right**, just
carry on with the loop.

## Useful starts and tools

- Mechanics: `olmSide`, `olmStartPhase`, `olmElement`, `olmMageHandDead` ("Start 4:1"),
  `olmSpecials`, and `olmShowFov`, which draws what he sees.
- `src/encounters/greatOlm/__tests__/olmTestHelpers.ts` builds an engine; its item table is trimmed,
  and has no scythe (22325). `createOlmTestEngine` builds its own item loader, so for one build
  `SimulationEngine` yourself with a wrapped `createOlmTestObjTypeLoader()`. `soloMethods.test.ts` shows
  drags, sessions and late clicks.
- Good gear can kill a claw in the middle of a long proof: use weak gear for loop counts.
- Olm needs no arena install as Yama does. Copy the helper, not Yama's test setup.
