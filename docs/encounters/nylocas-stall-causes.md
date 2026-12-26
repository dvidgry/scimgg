# The Nylocas: what causes early stalls

For learners. Each line is one mistake, what you see, and what to do. The method itself is in
[nylocas-trio-method.md](nylocas-trio-method.md).

**How it was measured.** Bots played 540 seeded trio rooms for each line, making only that mistake. The figure is the
share of rooms with a stall at or before the wave 20 check. With no mistake it is **3.5%**. They
played an earlier version of the planner, without Dinh's special, so read the figures against that 3.5%, not against today's rooms. Under about 7% cannot be told
apart from luck. "Never hit" means that role leaves it for the whole room; the other two still help once they have
nothing better, as a team does. These are the simulator's rooms, not recorded raids.

**Why a room stalls.** Before wave 20 is in, a wave waits 4 ticks if 12 or more are up when it checks. A dead one still
counts: a small for 2 ticks, a big for 6 or 7, and then the big's two splits count. So a big killed at the wrong time
costs more than a big left alone.

**Wave numbers.** This page names a stall by the wave held up. The Nylocas Stall Tracker plugin names the last wave in, one
lower, as RuneLite's Nyloer does: "stalls at 20" here is wave 19 there.

## Everyone: the three timings that matter most

| Mistake | Rooms stalled | What you see | Do instead |
| --- | --- | --- | --- |
| All three 18 bigs killed as they come in | **33%** | Six splits up at the wave 20 check | Kill them so they die after 20 spawns: west first, on tick 14 |
| 15 S big killed | **11%** | Its splits beside waves 16 and 17; stalls at 17-18 | Leave it. It expires |
| 12 S big killed in a full room | 7% | Its splits with waves 13-15; stalls at 15 or 17 | Kill it with fewer than 7 up, else hit smalls |

Leaving the 18 bigs a little too long costs nothing: 6 ticks late stalled no more rooms than on time.

## Melee

| Mistake | Rooms stalled | What you see | Do instead |
| --- | --- | --- | --- |
| 6 E big 8 ticks late | **16%** | Its splits still up when 10-11 come; stalls at 12-13 | Be on the east gate before it arrives. One tick late at most |
| 13 E big never hit | **14%** | It and its splits are there at the wave 20 check | Scythe it as 15 W small enters |
| 6 E big 4 ticks late | **12%** | As above | As above: this is the one to protect |
| 6 E big never hit | **12%** | Stall at 13 | As above |
| 7 E small never hit | 6.5% | Stall at 9 (may be luck) | Sulphur it straight after the 6 E scythe |

- 13 E big scythed early (from its first tick, or 6 ticks early) stalled 4-6% of rooms: near enough to luck. Late is worse
  than early only if it is never killed.
- 4 S big and 5 W big, late or missed, stalled 4-6%. The other two hit them as well, which hides it. They matter for the
  ticks you have afterwards: late here is late for the wave 6 splits and then for 6 E big.

## Ranger

| Mistake | Rooms stalled | What you see | Do instead |
| --- | --- | --- | --- |
| 5 W big never hit | 8.5% | Stalls at 12-13 | Pipe 4 W small, then bow it. Do not trust the melee's bow to kill |
| 14 E big never hit | 8% | Up at the wave 20 check | Blowpipe it once 13 E big is gone |
| 8 W big left to the mage | 8% | Stall at 13 | Ayak it together |

Under 7%, so not certain: 9 W big, 10 S and 12 W doubles, 14 E big killed too early.

## Mage

| Mistake | Rooms stalled | What you see | Do instead |
| --- | --- | --- | --- |
| 10 E big never hit | **10%** | Still up behind your barrages; stalls at 17-18 | Bow it once, then one blowpipe |
| 15 E small never hit | 7.6% | Stalls at 17-18 | Hit it before going to 14 E big |
| 6 W small never hit | 7.6% | Stalls at 9 or 13 | Ayak it before turning to 7 S |

## When it goes wrong

- **Stall at 12-13:** look back to wave 6. Either 6 E big was late or the wave 5 and 6 splits were not cleaned.
- **Stall at 17-18:** a big died too early (15 S, 12 S) or a mage call around 10 E and 15 E was missed.
- **Stall at 20:** an 18 big died too early, or 13 E or 14 E is still there.

## After wave 20: what loses the 255

Stalls at waves 29 and 30 are normal, and both example videos have them. What counts is when wave 31 comes in. Over 2160
auto mode rooms, 720 a role, with Dinh's special by the guide's conditions:

| Wave 31 in on tick | Stalls so far | Rooms with the boss at 2:55.2 |
| --- | --- | --- |
| 244 or sooner | 2 or fewer | 98% |
| 248 | 3 | 90% |
| 252 | 4 | 72% |
| 256 | 5 | 21% |
| 260 or later | 6 or more | None |

**One stall by wave 28 nearly always loses the 255.** 145 of the 2160 rooms had one, and 3 of them still made it, each on the
last tick that counts. The reason is the wave 28 smalls: they go by themselves 52 ticks after they spawn, which is in time only
if 28 was not late. Menace gives the same: "1 stall precap = 257 boss spawn at best". The rooms that missed:

| | Melee | Ranger | Mage |
| --- | --- | --- | --- |
| Rooms that missed 2:55.2, of 720 | 89 | 71 | 75 |
| A stall by wave 20 | 43% | 66% | 51% |
| A first stall at 21-28 | 10% | 1% | 12% |
| Wave 31 in on 256 or later, no stall before 29 | 15% | 6% | 11% |
| Wave 31 in on time, then a slow cleanup | 33% | 27% | 27% |

So with the special clearing waves 26-29, what is left to work on is a clean room up to wave 20, then the cleanup.

**What is up when 29 and 30 stall:** the wave 28 smalls (5-6, which are hard to clear and expire by themselves), and about 15 splits:
4-5 from the 26 and 27 bigs, 3-4 numbered 28, and 4-6 from the bigs that just died. The splits are the part a team can change.

Bots again, 540 rooms a line, one mistake each, on the earlier planner without Dinh's special. With none, **73%** made 2:55.2
(91% now), so it is the order of the lines that counts. Between about 68% and 78% was luck.

| Role | Mistake | Rooms at 2:55.2 |
| --- | --- | --- |
| Melee | Leaves splits to the others in waves 29-31 | **24%** |
| Melee | Leaves splits to the others in waves 5-19 | **31%** |
| Melee | 29 S big never hit | **48%** |
| Melee | 20 E big never hit | 61% |
| Melee | 13 E big never hit | 62% |
| Melee | Leaves splits to the others in waves 20-28 | 62% |
| Ranger | Leaves splits to the others in waves 29-31 | **43%** |
| Ranger | Leaves splits to the others in waves 20-28 | **51%** |
| Ranger | 30 W big never hit | **52%** |
| Ranger | Leaves splits to the others in waves 5-19 | **55%** |
| Ranger | 27 S big never hit | 63% |
| Mage | 27 E big never hit | **29%** |
| Mage | 27 W big never hit | **33%** |
| Mage | Leaves splits to the others in waves 29-31 | **40%** |
| Mage | 30 E big never hit | **44%** |
| Mage | Leaves splits to the others in waves 20-28 | 64% |

A 27, 29 or 30 big left alone stalls *fewer* waves. It loses the 255 because it, or its splits, are still up at the end.
Leaving a 26 big alone cost nothing (74-76%). Hitting 24 E, 25 W or 29 S only 16 ticks after it spawns gave
66-69%, at the edge of luck.
