---
name: method-guide
description: Build the live guide for a boss method - tile and NPC click cues with countdowns, an auto mode that plays it, a tile marker preset and matching lessons. Use when asked to show players where and when to click, add auto mode, or do for another boss what the Yama Godfly Guide does.
---

# Building a method guide

Start from a proven method doc ([method-research](../method-research/SKILL.md)). The worked example
is the Yama Godfly Guide:

| Part | File |
| --- | --- |
| Cues: what to click, and in how many ticks | `src/encounters/yamaP3/godflyGuide.ts` |
| Auto mode's inputs for a tick | `src/encounters/yamaP3/godflyAutoplay.ts` |
| Auto mode sending them | `src/hooks/useGuideAutoplay.ts` |
| Auto mode's mouse, drawn | `src/hooks/useGhostMouse.ts`, `src/components/GhostMouse.tsx` |
| Drawing | `clickCues` in `SceneCompositor.ts`, overridden in `YamaSceneCompositor.ts` |
| Tests | `src/encounters/yamaP3/__tests__/godflyGuide.test.ts` |

The drawing is shared: another boss overrides `clickCues` in its own compositor. Everything else is
the encounter's own. Do not generalize Yama's planner before a second boss shows what is common.
Keep `src/encounters/` free of `src/training/` imports, tests included.

## Pick the form

- **Guide plugin:** the player is in the real fight and wants the next click.
- **Auto mode:** they want to watch it done properly. Also the best test the method has.
- **Tile preset:** they know the method and want marks only.
- **Lesson:** they want to practice one skill and be judged. Use
  [training-tech](../training-tech/SKILL.md).

Build only the forms asked for, in that order: each checks the one before.

## The order of work

1. **Cues, as a pure function** of the published `SimulationState`: `null` when not guiding, an
   empty list for "hold still", else the next clicks with their ticks.
   - Replan every tick from the state. Never step through a script: a late hit, a restart or a click
     of the player's own must move the cues, not strand them.
   - Fix tiles only where the method depends on them, and let the planner choose the rest.
   - Take cooldowns, view and hazards from the encounter's own functions, not copies.
   - Return `null` for contracts, phases and weapons it was not made for.
2. **Plugin and setting**, with [add-plugin](../add-plugin/SKILL.md).
3. **Auto mode.** It makes the guide's own due click, plus what the guide leaves to the player:
   prayers, gear, potions, specials. Send them through the handlers the player's clicks use, once
   per tick, off in replays, lessons and manual stepping. It must add no positioning of its own, or
   watching it no longer shows the guide is right.
   - It reacts as a player can: to an attack once it is drawn, plus time to see it, not when the state
     first lists it. Test that against the cycle it is drawn on.
   - Its mouse is drawn for every guide: add the guide's cues to `onPlayed` in `App.tsx`, for the target it
     waits on (`nextGuideTarget`).
   - Send the tile of a run once (`isRunningTo` in `guideClicks.ts`), or the mouse goes back to it every
     tick. Test that, and that it waits on what it clicks next.
   - The aim is that the player can do the fight with the guide off. Tie each click to something they
     see and a count from it. The Doom guide's Learn mode (`delveLearn.ts`) shows how to judge those
     patterns and fade the help.
4. **Tile preset** in `src/data/tilePackPresets.ts`, with a test that its tiles are exactly those
   the route uses.
5. **Loadout and tuning**, with [method-tuning](../method-tuning/SKILL.md).

## Making it clear

The test: could someone who has never seen the method follow it at full speed?

- One thing to do now, filled in; the next one outlined with its countdown. Show up to three only
  when they come on ticks in a row.
- Countdown convention: 0 means click *while this tick shows*. A countdown must hold: if it said 2,
  the click is due 2 ticks later. Test that.
- Say "Wait" when waiting is right. A blank screen reads as broken.
- Merge clicks that are one walk: mark where it ends.
- Prefer routes with no clicks on back-to-back ticks.
- For a cycle fix, give the reason in a few words with the click
  ([cycle-recovery](../cycle-recovery/SKILL.md)).
- Use players' words, and say the gear and attack style the guide assumes.

## Traps already paid for

- A click made while a tick shows acts on the next tick. Off-by-one errors here look like "nearly works".
- Eating, drinking and equipping call off the attack under way. Click the target again after it,
  unless the gear just put on is for another target.
- An input sent twice can undo itself: prayers and the special toggle are switches.
- The weapon worn sets the attack speed, so equip before planning around it. Re-equip the off-hand
  after a two-handed special weapon.
- Multi-tile walks under way are not in the published state.

## Prove it

1. **A cue-follower:** a test player that knows only the cues. Over many seeds, every wall and every
   opening: no avoidable damage, the method's promise met, and countdowns that hold.
2. **Mistakes:** the same player with random wrong or missed clicks. Only what was already too late
   may land.
3. **Auto mode**, on the loadout's own hitpoints and supplies, to the kill.
4. **Break it on purpose.** For each rule, a change that removes it must fail a test:

   ```bash
   node .agents/skills/method-guide/scripts/break-it.mjs <config.json>
   ```

   The script's header describes the config. It works on temporary copies, runs an unbroken copy
   first, and fails if that one fails: a red baseline makes every "caught" meaningless.
5. **In the app:** one short look that cues draw on the right tiles and auto mode runs, within
   `AGENTS.md`'s browser reach limit. Whole fights belong in the headless tests.

Whole-fight tests take seconds each: set the file's `testTimeout` to fit a busy machine.

Report what was seen and what was not, how often it wins and with what damage, and what the guide
does not cover.
