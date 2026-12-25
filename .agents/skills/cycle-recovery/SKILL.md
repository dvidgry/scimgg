---
name: cycle-recovery
description: Work out and teach how to get back into a boss's cycle after a special, splash, late click or missed turn - "you saw X, so you are here, so do Y". Use for Great Olm cycle fixes and any fight whose method is a repeating loop that can slip.
---

# Cycle recovery

A method doc says how the loop runs. This says what to do when it has slipped, which is where
players lose fights. It needs the method's table first
([method-research](../method-research/SKILL.md)); for Olm, also
[the Olm brief](../method-research/references/great-olm.md).

## Recover from the state, not from the mistake

A special going off has many causes and one meaning: it tells the player where the cycle is. So:

1. **List what decides the boss's next steps** (Olm: facing, cycle step, auto owed, landed claw
   hits, ticks to the next step; and the player's tile and attack cooldown). Anything missing from the
   published snapshot is a gap to fill first.
2. **List what the player can see**, and which of those states each sight leaves possible. Seeing
   Crystal Burst on Olm means the step just taken was `SPECIAL` with the player in view, so
   `AUTO_1` is next, in 4 ticks. That is still two states: facing the middle and facing right need
   different answers. Say what tells them apart (here, his head), or give one answer right in both.
3. **Mark the loop's entry points**: each tick of the table with the full state it expects there.
4. **Search for the way back.** From each slipped state, try the method's own tiles, holding still
   and attacking, and play each on the engine to the first entry point. Rank by: damage and specials
   taken on the way, then clicks (none on back-to-back ticks if it can be helped), then ticks lost.
5. **Merge.** Players can learn about five answers, not fifty. Group states that share an answer,
   and accept a slightly slower one that covers more cases. Report what merging costs.

Deal with the hazard first. A route that rejoins the loop through the lightning is not a fix: the
special's own dodge is part of the route.

## The recovery table

Goes in the method doc under "Getting back into the cycle":

| You see | So he is | Do this now | You are back when | Costs |
| --- | --- | --- | --- | --- |
| *what is on screen, in player words* | *facing, and next step* | *tile or target, and when* | *a sight, not a tick count* | *ticks, hits taken* |

Every loop needs rows for: each special, by name; an attack that should have been skipped; a splash
or a hit of 0 where the loop relies on damage; a click one tick late; a turn the wrong way or not
at all; and starting from cold, such as after a phase change. Where the right answer is "keep
going, it fixes itself", write that: it stops the player from making it worse.

Explain the *why* once, in a sentence a player can reuse ("he skips whatever he was about to do when
you are out of his sight, so be out of sight on the special"). Someone who knows why can fix a case
the table lacks.

## Prove it

- For each row, build the slipped state **through play** (make the mistake on the engine), follow
  the row, then run two full loops and assert the method's promise holds again.
- Then sweep: from every tick of the loop, one tick late, one wrong tile and one splash, across
  seeds and both walls. Assert it always gets back, and write down the worst case. States that
  never recover are missing rows.
- Try "carry on with the loop as if nothing happened" first. If it recovers as well as the row does, the
  row is superstition: teach carrying on. Report both rates, by variant.

## Teaching it

- **Live guide:** plan from the published state every tick
  ([method-guide](../method-guide/SKILL.md)), so recovery needs no separate mode. Show the reason
  beside the click while recovering: what was seen and what this click does.
- **Lesson:** one slip per variation, starting just before it
  ([training-tech](../training-tech/SKILL.md)). Judge whether the player got back into the cycle,
  not the route they took.
