# Plan: Nylocas trio practice room

**Goal.** Play the 31 Nylocas waves live, at trio scale, as melee, ranger or mage, with bots in the other two roles.
Everyone follows Menace's calls. The Nylocas to hit next is marked, with the weapon to use.

Evidence: [facts](../encounters/nylocas-facts-spec.md), [method](../encounters/nylocas-trio-method.md),
[open questions](../encounters/nylocas-open-questions.md).

## What the player sees

- Setup: role, start wave, guide on or off.
- One filled mark on the Nylocas to hit now, labelled with the weapon: SCYTHE, SULPHUR, AYAK, BOW, PIPE, CHIN,
  BARRAGE. The next one or two outlined with a countdown. Both halves of a double are marked.
- FILL when nothing is due, on the best split. WAIT when hitting early is wrong (13 E, 26 S).
- A mark for a flicker counts down to its colour change.
- Dimmed: those that will expire in time, and those that belong to a teammate.
- Wave, live count against the cap, and ticks to the next check. After the room: stalls, and calls missed or late.

## Approach

1. **Room.** New encounter `nylocas`, `unlisted` until it is good. Map square (51, 66). A wave scheduler with natural
   stalls and the cap; flickers by changing NPC type, as Zulrah does; pillars as in the Inferno.
2. **Calls.** One table per role, as data: wave, lane, target, weapon, earliest and latest tick, condition. A pure
   planner turns table and room state into the next targets. It replans every tick, so a miss moves the marks.
3. **Bots.** They play the same planner, so what they do is what the guide teaches. Each is an encounter-owned NPC, as
   thralls are, drawn with a player's body. Attack maths is the engine's own. They roll on their own random stream.
   Style immunity, barrage, chin and scythe areas have to be applied to their hits by the encounter.
   Not chosen: real extra players. The tick loop, snapshot, renderer and audio all assume one.
4. **Marks.** The Doom guide's cue drawing, plus a new hook for colours per NPC.

## Slices, each playable

| # | Slice | Done when |
| --- | --- | --- |
| 1 | Room and waves, no bots | A test reproduces wave ticks, cap, stalls, flickers, expiry and split timing; paths match replays |
| 2 | Melee calls and marks; ranger and mage bots | Bots plus a cue-following melee: no stall before wave 29 in most seeds, and 2-4 stalls in all, the pace of the 252 and 255 videos |
| 3 | Ranger and mage as the player; melee bot | The same, for each role |
| 4 | Results, start wave, three loadouts | Each preset passes the preset tests |

Not in this plan: Nylocas Vasilias, Hard Mode, other scales, and Dinh's bulwark, which the simulator does not support.
Menace calls it for bad rooms only; the guide will say "Dinh's here in game".

## Risks

- Paths come from replays, and flicker ticks from videos, read by eye. Several runs are compared before a tick is trusted.
- Three attackers and about 30 Nylocas are more than any current fight draws. Frame rate is measured in slice 1.
- "Most seeds" in slice 2 gets a number once the bots play.
