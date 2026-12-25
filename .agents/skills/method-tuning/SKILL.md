---
name: method-tuning
description: Improve the gear, inventory, prayers, potions and special attacks behind a boss method by measuring whole seeded fights with auto mode. Use for best-in-slot questions, loadout improvements, potion or special timing, or comparing two routes or weapons.
---

# Tuning a method

Needs an auto mode that plays the method ([method-guide](../method-guide/SKILL.md)). For a quick
gear answer without one, do step 2 only and say that is what it is.

## 1. Fix the question

Write the measure (usually median ticks to the kill, among fights won), what may change, and what
may not. State the assumptions that swing the answer: boosted levels, prayers and whether they are
unlocked, the contract or raid scale, the element or defence state. Ask only if the answer changes
which gear is legal; otherwise state the assumption and go on.

## 2. Sweep the gear

Score every legal combination with the simulator's **own** damage functions at the levels the fight
is played at, not with a formula rewritten for the purpose. Mix sets freely. Count set effects,
both weapons' off-hands, and gear swapped mid-fight.

- Check that a stat does anything before crediting it. The simulator ignores the ammo slot's
  bonuses, for one, so a blessing scores nothing there though it does in the game: say so.
- Report the runner-up and the gap. Under 2% is a tie: prefer what players own, or what is worn already.
- If the answer rests on a fitted number, vary that number and say where the winner changes.

## 3. Tune the play

Test one change at a time. Ideas that paid off for Yama:

- opening Defence-reducing specials, each as early as the weapon allows (about a quarter off the kill time);
- drinking between attacks: a brew just after one, then the boost before the next, minding the
  shared potion delay;
- one divine dose to stop levels draining, with regular doses to restore them after brews;
- small heals for chip damage, so brews and their stat drain are rarer.

## 4. Measure fights, not theory

- At least 60 seeded fights per case, the same seeds on both sides, from a real start: supplies on,
  Mark or prepots as the player would have them, and hitpoints not infinite.
- Record: wins, median and range of ticks, lowest hitpoints, **damage that should have been
  avoided** (must be zero), doses used, attacks at full boost, and specials landed.
- Report luck honestly: specials miss, so give how often both, one and none land.
- A faster change that adds deaths or avoidable damage is not an improvement.
- Run cases side by side in separate processes, a few at a time, and write results to files. Put
  throwaway tests in a `zz*.test.ts` and delete them. Never commit a benchmark as a test.

## 5. Land it

1. Lay the preset out with [loadout-presets](../loadout-presets/SKILL.md) and update its tests.
2. Auto mode goes by what is carried, so an unusual inventory degrades and does not break.
3. Pin behavior with a test per rule, not the measured averages. Faster fights can stop a chosen seed
   from exercising its rule, so rerun the break-it check from
   [method-guide](../method-guide/SKILL.md) after each tuning change.
4. Put the numbers, their conditions and the assumptions in the method doc.
5. New items can need a new cache trim before a build. If `npx tsx scripts/setup.ts --check` says so:
   `npx tsx scripts/fetch-cache.ts --offline`, then `npx tsx scripts/trim-cache.ts`.
