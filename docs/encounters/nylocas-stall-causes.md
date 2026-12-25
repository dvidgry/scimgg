# The Nylocas: what causes early stalls

For learners. Each line is one mistake, what you see, and what to do. The method itself is in
[nylocas-trio-method.md](nylocas-trio-method.md).

**How it was measured.** Bots played 540 seeded trio rooms for each line, making only that mistake. The figure is the
share of rooms with a stall at or before the wave 20 check. With no mistake it is **3.5%**. Under about 7% cannot be told
apart from luck. "Never hit" means that role leaves it for the whole room; the other two still help once they have
nothing better, as a team does. These are the simulator's rooms, not recorded raids.

**Why a room stalls.** Before wave 20 is in, a wave waits 4 ticks if 12 or more are up when it checks. A dead one still
counts: a small for 2 ticks, a big for 6 or 7, and then the big's two splits count. So a big killed at the wrong time
costs more than a big left alone.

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

## After wave 20

The cap is 24, and a stall or two at waves 29-31 is normal: both example videos have them. In the simulator, 240 rooms
of it, a boss spawn of 2:55.2 needed wave 31 in by tick 252, which is four stalls. With three nearly every room made
it, with five about one in four.
