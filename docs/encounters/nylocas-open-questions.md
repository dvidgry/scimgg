# The Nylocas: open questions

What the evidence read so far does not settle. Where the room needed an answer it uses the simulator policy below, which
is a choice and not evidence.
Blert's public replay page shows every Nylocas's tile, style and wave tick by tick, and every player attack, so 1-4 can
be read off several runs by eye.

| # | Question | What is known |
| --- | --- | --- |
| 1 | Do flickers in the east lane change on the same ages as in the south and west? | South and west: middle style at ages 5-6, final from 7 (videos) |
| 2 | Whether one walks around another in its way | Settled otherwise: each one's pillar and walk are in [nylocas-pathing.md](nylocas-pathing.md). 10 S west stepped around a split once |
| 3 | Which pillar a split goes to | Nothing found |
| 4 | Where and when aggressive ones start to attack, and whom they pick | They stop a little before attacking (wiki). They stand for a tick once on the floor (replays) |
| 5 | Pillar hitpoints, and damage to them | Up to 50 to the team when one falls (wiki). All four together, to fit a value against: V252 97.9% at tick 46, 92.1% at 114, 82.6% at 180, 67.8% at 223, 61.9% at 248, 54.4% at the end. V255 98.8% at 46, 95.3% at 114, 85.5% at 180, 73.0% at 222, 54.3% at 268 |
| 6 | Explosion radius | "In a radius" (Blert guide) |

## Simulator policies

| # | Policy | Where |
| --- | --- | --- |
| 1 | Flickers show the middle style from age 5 and the final one from age 7 in all three lanes | `nylo.ts` |
| 2 | One whose stop is taken goes to the nearest free tile of its pillar, and shares when none is free. Nothing walks around another on the way | `nylo.ts` |
| 3 | A split's style, tile and pillar are random, on the encounter's seed | `NylocasEncounter.ts` |
| 4 | An aggressive one goes for a random team member. Bots take no damage | `NylocasEncounter.ts`, `nylo.ts` |
| 5 | Pillar hitpoints and hits are fitted to the two videos' percentages. A fall deals the most the wiki gives; all four down kills | `support.ts` |
| 6 | Explosion radius is 1 | `nylo.ts` |
| 7 | A hit's style is judged on the tick it is launched. Only the Nylocas clicked locks out a player who used the wrong style, not the others an area hit reaches | `NylocasEncounter.ts` |
| 8 | A Nylocas can first be hit at age 1 | `planner.ts` |
| 9 | Bots change weapon only: their armour stays, and their accuracy and max hits are those of `NYLOCAS_BOT_GEAR`, the switch for the style each role uses most | `arsenal.ts` |
| 10 | A call counts as missed when its Nylocas reaches age 16 untouched by the player, or 6 ticks past the call's own earliest age if that is later | `NylocasEncounter.ts` |
| 11 | Vengeance and Vengeance Other share one 50 tick cooldown. The rebound lands the next tick, and damages a Nylocas of any style (the melee guide: "let veng kill it") | `lunarSpells.ts`, `NylocasEncounter.ts` |
| 12 | Spellbook Swap holds back the next attack for 4 ticks and nothing else. No autocast from the swapped book | `CombatSystem.ts` |
| 13 | Vengeance Other goes by itself to the first teammate without one, the mage first, as bots cannot be clicked. A bot takes no damage but rebounds a rolled hit. Bots have no thralls | `NylocasEncounter.ts` |
| 14 | Vengeance's graphics are 726 and 725 (Other). Vengeance Other uses Vengeance's sound; Spellbook Swap has none | `lunarSpells.ts`, `coreAudioRules.ts` |

## Not read

The ranger and mage example videos linked in Menace's channels were not watched. Those two roles follow the written
guides; only melee was checked against video.
