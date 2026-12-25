import type { NylocasLane, NylocasStyle } from '../../npcs/nylocas/constants';
import type { WeaponKey } from './arsenal';
import type { NylocasRole } from './controls';

/** One line of docs/encounters/nylocas-trio-method.md: this role's hit on a wave Nylocas. */
export interface NylocasCall {
  readonly wave: number;
  readonly lane: NylocasLane;
  readonly size: 1 | 2;
  readonly weapon: WeaponKey;
  /** The least age, in ticks since it spawned, at which the hit is wanted. */
  readonly from: number;
  /** The most attacks to spend on it; absent, until it is dead. */
  readonly hits?: number;
  /** A prefire: made the first tick it can be, with nothing started before it that would make it late. */
  readonly prefire?: true;
  /** Stand this many tiles into the room from its lane's gate; 0 is the tile touching the gate. Absent, anywhere in range. */
  readonly gate?: number;
  /** Menace's count for 11 W big: this wave's splits still up decide how often to hit it (`hitsBeside`). */
  readonly beside?: number;
  /** Made only where the special's area takes in at least this many it can hurt. */
  readonly crowd?: number;
  /** Made only with fewer than this many alive: it adds two splits, and a fuller room has no space for them. */
  readonly under?: number;
}

const LANES: Readonly<Record<string, NylocasLane>> = { E: 'east', S: 'south', W: 'west' };

/**
 * `wave lane size weapon`, in the order the method gives them, then `@n` for a least age, `xn` for a most number of
 * attacks, `<n` for a room with fewer than n alive, `~n` to count wave n's splits, `+n` for a special that takes in n, `!` for a prefire and `gn` to stand n tiles in from the gate. Between two that are ready at once, the earlier line wins.
 */
function parseCalls(lines: string): readonly NylocasCall[] {
  return lines
    .trim()
    .split('\n')
    .flatMap((line) => line.split(','))
    .map((text) => {
      const [wave, lane, size, weapon, ...limits] = text.trim().split(' ');
      const hits = limits.find((limit) => limit.startsWith('x'));
      const gate = limits.find((limit) => limit.startsWith('g'));
      const under = limits.find((limit) => limit.startsWith('<'));
      const crowd = limits.find((limit) => limit.startsWith('+'));
      const beside = limits.find((limit) => limit.startsWith('~'));
      return {
        wave: Number(wave),
        lane: LANES[lane],
        size: size === 'big' ? 2 : 1,
        weapon: weapon as WeaponKey,
        from: Number(limits.find((limit) => limit.startsWith('@'))?.slice(1) ?? 0),
        ...(hits ? { hits: Number(hits.slice(1)) } : {}),
        ...(under ? { under: Number(under.slice(1)) } : {}),
        ...(crowd ? { crowd: Number(crowd.slice(1)) } : {}),
        ...(beside ? { beside: Number(beside.slice(1)) } : {}),
        ...(limits.includes('!') ? { prefire: true as const } : {}),
        ...(gate ? { gate: Number(gate.slice(1)) } : {}),
      };
    });
}

export const NYLOCAS_CALLS: Readonly<Record<NylocasRole, readonly NylocasCall[]>> = {
  melee: parseCalls(`
    1 S small ayak, 1 E small sulphur x1
    4 S big ayak ! g0
    5 W big bow x1 ! g0, 2 S small sulphur x1, 5 S small sulphur
    6 E big scythe !
    7 E small sulphur
    8 S small sulphur
    9 W small sulphur
    11 W big ayak ~10
    12 E small scythe, 12 S big scythe <7
    13 S small sulphur
    14 W small sulphur
    13 E big scythe @24, 15 W small sulphur
    19 W big ayak @2
    20 E big scythe !
    21 S small scythe
    22 S small pipe x1, 22 S small sulphur
    23 E big ayak x1 !
    24 E big scythe !
    24 W big scythe
    25 W big scythe
    26 S big bulwark x1 +4, 26 S big scythe @10
    29 S big bulwark x1 +4, 29 S big scythe !, 29 E small sulphur
    30 S small sulphur`),
  range: parseCalls(`
    1 W small bow
    2 E small bow
    3 S small bow
    4 W small pipe, 5 W big bow g0
    6 S small chin, 7 S big bow
    8 W big ayak x1 g1
    9 W big chin x1 g1, 9 W big bow, 8 E small pipe
    10 W small chin, 10 S small chin
    11 W big ayak ! g1 <9
    12 W small scythe
    13 W small pipe, 13 S small pipe
    14 S small pipe, 14 S small ayak, 14 E big pipe @15
    15 W small pipe, 16 W small pipe
    17 W big ayak
    18 W big pipe @14, 18 S big bow @14, 18 E big bow @14, 19 S big ayak @2
    20 W big bow
    21 E small chin
    22 W big bow
    23 S big bow !, 23 W small pipe
    24 W big bow
    25 S big bow !
    27 S big bow
    29 W small pipe
    30 W big pipe, 30 S small chin
    31 W small pipe, 31 S small chin`),
  mage: parseCalls(`
    1 S small ayak
    3 E small ayak
    4 S big ayak ! g0
    5 E small ayak
    6 W small ayak, 7 S big bow, 7 S small ayak
    8 W big ayak
    9 W big bow x1, 9 E small ayak
    10 E big bow x1, 10 E big pipe x2, 10 E small pipe
    11 E small barrage, 11 S small barrage
    13 W small ayak
    14 W small ayak, 14 S small ayak
    15 E small ayak
    16 E small ayak
    17 E big ayak, 17 W big ayak
    19 E big ayak @2, 19 S big ayak x2
    20 S big ayak x1, 20 S big bow, 20 S big claws, 19 W big ayak
    21 W small barrage
    22 E big ayak, 22 E big scythe
    23 E big ayak, 23 S big ayak
    24 S big ayak
    25 E big ayak
    26 W big ayak x1, 27 W big ayak, 26 W big ayak
    27 E big ayak, 26 E big ayak
    29 E small ayak
    30 E big ayak
    31 E small ayak, 31 E small pipe`),
};

/**
 * How many attacks a big is worth beside `splits` of the wave before: "If there are 4 wave 10 splits, ayak it once ... 3 wave
 * 10 splits, ayak it twice ... 2 or less, ayak the wave 11 mage big until it is dead" (Menace's melee guide).
 */
export function hitsBeside(splits: number): number {
  return splits >= 4 ? 1 : splits === 3 ? 2 : Number.POSITIVE_INFINITY;
}

/**
 * Left alone once they are in the room: "These will ALWAYS expire" (Menace). They are the wave 1 and 2 mages and the wave
 * 3 and 4 melees, on the north-east pillar.
 */
export function isIgnored({ wave, split, styles: [style], size }: IgnoredNylo): boolean {
  if (split || size === 2) return false;
  return style === 'mage' ? wave <= 2 : style === 'melee' && (wave === 3 || wave === 4);
}

interface IgnoredNylo {
  readonly wave: number;
  readonly size: 1 | 2;
  readonly split: boolean;
  readonly styles: readonly NylocasStyle[];
}
