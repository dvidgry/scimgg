# The scythe's 3:1 on the Melee Hand (Great Olm)

What the Olm Guide plugin (`src/encounters/greatOlm/scytheGuide.ts`) tells the player to do: three scythe
hits for each attack taken, every special skipped. The fight's own rules are in
[great-olm-facts-spec.md](great-olm-facts-spec.md).

## Sources

- Name and use: <https://oldschool.runescape.wiki/w/Chambers_of_Xeric/Strategies#Great_Olm>. It gives no
  tiles or ticks for the method.
- The tiles and ticks are the simulator's own, found by solving his cycle by its rules. No video of the
  method was watched, so a community route may differ.

## The loop

The Mage Hand is down ([the shadow's part](olm-shadow-method.md)), and the player stays on the column beside him: 37 with Olm East, 28 with Olm West.
+0 is the tick he turns to face the Melee Hand. A click is made on the tick shown, for the next to act on.

| Tick | East | West | What it does |
| --- | --- | --- | --- |
| +0 | Click the hand from 37, 38 | From 28, 50 | Hits on +2 and +7. Take his one attack on +4 |
| +7 | Run to 37, 45 | 28, 43 | Out of his sight: he turns to the middle on +12 |
| +11 | Click the hand | The same | Hit on +13 |
| +13 | Run to 37, 38 | 28, 50 | Out of his sight: he turns back on +16 and skips his special |

**In the Flame phase** his attack can be a Flame Wall, so it is taken where he cannot cast one:

- **East:** wait on 37, 37 instead of 37, 38, and after the hit on +2 step to 37, 35. Click the hand again
  once he has attacked on +4.
- **West:** stand on 28, 51 instead of 28, 50.

The tile marker preset `great_olm_scythe_3_1` ("Scythe 3:1") marks all of these.

## Getting back in

He looks at where the player ended the tick before. Out of his sight he turns instead of acting: an attack
is owed on his next step, a special is gone. Everything follows from that and from which way he faces:

| You see | Do | Back in |
| --- | --- | --- |
| Faces the Melee Hand, his attack next | Stay, take it, keep hitting | About 4 ticks |
| Faces the Melee Hand, no attack next | Keep hitting | About 5 ticks |
| Faces the middle, his special next, time to move | Run toward the Melee Hand's far side, out of his sight | Up to a cycle |
| Faces the middle, his special next, too late to move | It comes out: answer it, below | About 2 ticks |
| Faces the middle, his attack next | Stay, take it, keep hitting | Up to a cycle |

| Special out | Answer |
| --- | --- |
| Crystal Burst | Step off the tile: it erupts under where the player stood |
| Lightning | Step out of its line. A hit turns protection prayers off |
| Teleport | Get to the portal: damage grows with the distance from it |
| Flame Wall | Run out of the row before it closes, two ticks after the cast |

A special does not lose the loop by itself. If he faces the same way as the loop has him, carry on.

## How the guide applies it

- `cyclePlanner.ts` solves the best way on from every state on the column: row, facing, his next step, what he
  owes, the weapon's cooldown. The guide replans each tick, so a slip needs no script.
- While something is on the floor, a short search finds the way through it to the solved cycle.
- The words on screen say where he is, what to do and why, and out of the loop when the player is back: see
  the note, below.
- It does not guide the scythe without one, with a Melee Hand that is not up, in the Head Phase, or in phases 1
  and 2 while the Mage Hand is alive, as the Melee Hand can clench until then.

### The note

While a method is being taught, the note at the scene's left says where he is, on the scythe and the shadow:

- the phase, its element, and which way he faces;
- **A N A S** with the step to come marked, what comes on it, and in how many ticks;
- how that shows: what he did last, counted in steps from his S (or his rise), as an attack he skipped or
  owes leaves no other count to go by;
- what to do about it, and why it works;
- out of the loop, any special to answer first, and the ticks until the player is back.

## Measured in the simulator

- Following the cues, both walls, every element, phases 1 and 3: about 3.0 hits, 1.0 attack taken and no special
  a cycle.
- With 10% of clicks late: 2.7 to 2.9 hits, 1.2 to 1.3 attacks, 0.06 to 0.09 specials. With 25%: 2.5 to 2.8 hits,
  1.4 to 1.6 attacks, 0.2 to 0.36 specials.

## Auto mode

An option under the plugin, off by default (`olmGuideAutoplay.ts`). It makes the due click as each tick shows
and does what the guide leaves to the player: Piety, the protection prayer, the potions, and the Elder maul's
special whenever there is energy for it, then back to the scythe. The Max (Shadow) loadout carries all of it.

On that loadout with its own hitpoints and supplies, over 120 fights (both walls, phases 1 and 2), it killed the
hand every time, in a median 102 to 104 ticks, hurt by no sphere, burst, portal, wall or lightning.

Its mouse is drawn (`GhostMouse.tsx`): it waits on the next target, and marks each click in the tick it is made
in, changing the side panel's tab by its F-key where the click needs it. It clicks the tile of a run once, then goes ahead to
the next target.

In phase 3 it plays the Melee Hand only: there, a hand left down for 33 ticks comes back, so it does not finish
the phase by itself.
