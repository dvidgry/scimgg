---
name: method-research
description: Research a named boss method (Yama Godfly, Olm 3:1 scythe, 12:0 or 8:1 Shadow) and turn it into a proven method doc with tiles, ticks, start, loop and failure cases. Use before building a guide, auto mode, lesson, tile preset or loadout for a method, or when sources disagree about one.
---

# Researching a method

The output is `docs/encounters/<encounter>-<method>-method.md`, plus an engine test that plays the
method. [`yama-godfly-method.md`](../../../docs/encounters/yama-godfly-method.md) is the worked
example. Nothing is built on a method until both exist: community sources name methods and show
them, but rarely state every tile and tick, and a guide that is one tick wrong teaches damage.

For the Great Olm, read [the Olm brief](references/great-olm.md) first.

## The working path

1. **Pin down which method.** Write one line: boss, phase, target, weapon and its speed, what the
   name's numbers count, and which variants (wall, contract, opening) it covers. Players use one
   name for several routes. If two are plausible, ask which, with a link to each.
2. **Read what the repo knows.** In `docs/encounters/`: the facts spec, open questions and policy.
   In code: the encounter's snapshot type, `src/data/tilePackPresets.ts`, `src/data/playerPresets.ts`
   and the encounter's `__tests__` (some already play a method headlessly).
3. **Read the sources**, under the
   [evidence standard](../../../CONTRIBUTING.md#the-evidence-standard) and the source rules in
   [`AGENTS.md`](../../../AGENTS.md): the wiki's strategy page, the video the method comes from,
   published tile packs. Log each claim with its source and whether it was *stated*, *read off
   video* or *worked out in the simulator*. Say what a source is silent on. A search engine's
   summary, or a title, is not a source. If a video cannot be read frame by frame, say so and ask
   the user for the part that matters instead of guessing it.
4. **Fill in the method table** (below). Any blank is an open question, not a guess. When sources give
   tiles but no ticks, search for the ticks: a small model of the boss's rules, the player's tile and the
   attack cooldown lists the candidate loops in seconds, and the engine settles them. Mark the result as
   the simulator's own route, not the community's.
5. **Play it on the engine.** Write a headless test that makes the table's clicks on the table's
   ticks and asserts the method's promise: attack ticks, attacks taken, specials taken, tiles.
   Cover every wall, variant and random attack the boss can roll (each Olm element), and enough loops
   that the end of one is proven to lead into the next. One seed proves nothing: a route that breaks in
   half of the flame fights looks perfect in an acid one.
6. **Break it.** One tick late on each click that matters; the wrong tile; a splash or a miss.
   Record what each costs. This becomes the "what goes wrong" section, and the input for
   [cycle-recovery](../cycle-recovery/SKILL.md).
7. **Settle conflicts by evidence, in the open.** Where a source and the engine disagree, check the
   captures before either. Never bend the encounter so that a method works: a mechanic change is its
   own change, with evidence and the user's decision. A conflict that stays open goes in the
   open-questions file and is named to the user.

`console.log` does not show in this repo's Vitest runs: write a probe's output to a file.

## The method table

One row per tick of the loop, counted from a tick the player can see (a beat, a head turn):

| Tick | Player does | Ends on tile | Boss does, and why | Room for error |
| --- | --- | --- | --- | --- |

State the tick convention once and keep to it: Yama's doc gives the tick on which a step or hit
*happens*; the click is made while the tick before shows. Around the table the doc also gives:

- the start: from what state, how to recognize it, and the clicks that lead into tick 0;
- the promise: attacks dealt, attacks taken and ticks lost per loop;
- what may vary (a splash, a special, a wave) and the branch for each;
- the tiles with their use, and the mirrored set for the other wall;
- sources, open questions, and what is the simulator's own route and not the community's.

## Choosing between routes

Effectiveness is one axis; the learner is the other. The user has chosen an easier skip over a
faster one. For each candidate give: hits per loop, clicks per loop, clicks on back-to-back ticks,
and how many clicks allow no lateness. Prefer the easier route when the gap is small, say what it
costs, and let the user decide when it is not.

A user's correction ("the skips feel wrong") outranks a passing test: go back to the source and
compare tick by tick. The Yama guide avoided all damage for a while and still taught the wrong skip.

## Done when

The table has no blanks, each variant's test passes and each late click's test fails as described,
and the user has been told the open questions. Then build with
[method-guide](../method-guide/SKILL.md) and tune with [method-tuning](../method-tuning/SKILL.md).
