import type { NylocasLane, NylocasStyle } from '../../npcs/nylocas/constants';
import type { WeaponKey } from './arsenal';
import type { NylocasRole } from './controls';
import { goalStillOn, type NylocasGoal } from './goals';

/** One line of docs/encounters/nylocas-trio-method.md: this role's hit on a wave Nylocas, or on a big's splits. */
export interface NylocasCall {
  readonly wave: number;
  readonly lane: NylocasLane;
  readonly size: 1 | 2;
  /** Splits that dropped in that lane and go by that wave (`splitWave`). */
  readonly split?: true;
  readonly weapon: WeaponKey;
  /** The least age, in ticks since it spawned, at which the hit is wanted. */
  readonly from: number;
  /** The most attacks to spend on it; absent, until it is dead. */
  readonly hits?: number;
  /** A prefire: made the first tick it can be, with nothing started before it that would make it late. */
  readonly prefire?: true;
  /** Stand this many tiles into the room from its lane's gate; 0 is the tile touching the gate. Absent, anywhere in range. */
  readonly gate?: number;
  /** Hit until it is seen to die, whatever teammates have on its way: the player cannot know of that. */
  readonly untilDead?: true;
  /** A whole melee set goes on for it, not the quick switch: it is known long before. */
  readonly fullSwitch?: true;
  /** A special: Dinh's, for one of the rooms the guide has it for, or the ranger's claws. */
  readonly special?: SpecialRule;
  /** Made only with fewer than this many alive, for a prefire without those of its own wave: it adds two splits, and a fuller room has no space for them. */
  readonly under?: number;
  /** The last age to hit it at. For doubles, the last at which they are side by side, so that one swing has both. */
  readonly until?: number;
  /** For doubles: only if no line before it can be made on them, and with both untouched. */
  readonly otherwise?: true;
  /** Only while no other small melee Nylocas can take a hit: with one, that fits before the Scythe on the pair. */
  readonly withoutFill?: true;
}

/** One the special's rules look at: alive, as it will be when the plan is made. */
export interface SpecialNylo {
  readonly wave: number;
  readonly lane: NylocasLane;
  readonly size: 1 | 2;
  readonly split: boolean;
  readonly styles: readonly NylocasStyle[];
  readonly age: number;
}

export interface SpecialRoom {
  readonly up: readonly SpecialNylo[];
  /** The last wave spawned. */
  readonly wave: number;
  /** The waves held up so far, once for each stall. */
  readonly stalls: readonly number[];
  readonly goal: NylocasGoal;
}

/** A room that a special is for, and how it is placed. */
export interface SpecialRule {
  /** In a few words, for the player. Absent for one that every room has. */
  readonly why?: string;
  readonly when: (room: SpecialRoom) => boolean;
  /** How many melees it must hit, its target included. */
  readonly least: number;
  /** The energy to have before it. */
  readonly energy: number;
  /** A big to stand too far from to hit. */
  readonly spares?: { readonly wave: number; readonly lane: NylocasLane };
}

/** With fewer up the scythe goes on 12 S big: its two splits fit. */
const BEHIND_FROM = 7;
/** "A good team can consistently make it through transition with all bigs dead and only 4-8 splits in the room." */
const GOOD_TRANSITION_UP = 8;

const isBadTransition = ({ up }: SpecialRoom) => {
  // Those from before 20 came in: a split of that number was up by then.
  const old = up.filter(({ wave, split }) => wave < 20 || (split && wave === 20));
  return old.length > GOOD_TRANSITION_UP || old.some(({ wave, size }) => size === 2 && wave >= 18);
};

/**
 * "DINHS EXAMPLES" of Menace's melee guide. Before the cap there is one only, on full energy: it is back for the boss
 * ("costs 0 spec"). Each stands before the scythe on the same big, which it takes the place of.
 */
const DINHS_CALLS: readonly NylocasCall[] = [
  {
    // "Wave 12 Dinhs on Wave 13 if behind and 4 melees in room", "use dinhs on the wave 12 big, not the wave 13 big":
    // "popping both the 12/13 big same tick can cause wave 14-16 stalls".
    ...bash(12, 'south', 2, 10),
    special: {
      why: 'behind, 4 melees',
      when: ({ wave, up }) => wave >= 13 && up.length >= BEHIND_FROM,
      least: 4,
      energy: 100,
      spares: { wave: 13, lane: 'east' },
    },
  },
  {
    // "Wave 13 Dinhs on Wave 15 if behind and 12 splits melee/melee". Nothing else from the south splits into 13-15.
    ...bash(13, 'east', 2, 22),
    special: {
      why: 'both 12 splits melee',
      when: ({ wave, up }) =>
        wave >= 15 &&
        up
          .filter((nylo) => nylo.split && nylo.lane === 'south' && nylo.wave <= 15 && nylo.wave >= 13)
          .filter(({ styles: [style] }) => style === 'melee').length === 2,
      least: 3,
      energy: 100,
    },
  },
  // "Dinhs wave 21 or wave 22 (1 tick after they enter the room) if you had a bad transition (VERY RARE)".
  ...([21, 22] as const).map(
    (wave): NylocasCall => ({
      ...bash(wave, 'south', 1, 9),
      special: {
        why: 'bad transition',
        when: (room) => room.wave >= wave && isBadTransition(room),
        least: 4,
        energy: 50,
      },
    }),
  ),
  {
    // "force 1-2 stall 29 for better cleanup", "Even if it will only kill 3 splits": the big and three.
    ...bash(26, 'south', 2, 10),
    special: { why: 'fewer 29 stalls', when: () => true, least: 4, energy: 50 },
  },
  {
    // "Wave 29 Dinhs (252 dim only)"
    ...bash(29, 'south', 2, 0),
    // A 252 is on while nothing up to 29 has stalled. The check for 30 mostly has by the time the big is in.
    special: {
      why: '252 pace',
      when: ({ stalls, goal }) => goalStillOn(goal, stalls.length) !== '255' || stalls.every((wave) => wave > 29),
      least: 4,
      energy: 50,
    },
  },
];

/** "Clawspec 20 west as it enters the room": the energy is back for the boss, with the Lightbearer on for the waves. */
const CLAWS_CALL: NylocasCall = {
  wave: 20,
  lane: 'west',
  size: 2,
  weapon: 'clawSpec',
  from: 0,
  hits: 1,
  special: { when: () => true, least: 1, energy: 50 },
};

function bash(wave: number, lane: NylocasLane, size: 1 | 2, from: number): NylocasCall {
  return { wave, lane, size, weapon: 'bulwark', from, hits: 1 };
}

const LANES: Readonly<Record<string, NylocasLane>> = { E: 'east', S: 'south', W: 'west' };

/**
 * `wave lane size weapon` in the order the method gives them, the size being `split` for a big's splits. Then `@n` for a
 * least age, `-n` for the last age (of a pair, the last side by side), `xn` for a most number of attacks, `&` to go on
 * until it is seen to die, `<n` for a room with fewer than n alive, `?` for a pair that no line before can be made on, `/`
 * for a room with no melee Nylocas to fill on, `!` for a prefire, `+` for a full switch and `gn` to stand n tiles in from
 * the gate. Between two that are ready at once, the earlier line wins.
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
      const until = limits.find((limit) => limit.startsWith('-'));
      return {
        wave: Number(wave),
        lane: LANES[lane],
        size: size === 'big' ? 2 : 1,
        ...(size === 'split' ? { split: true as const } : {}),
        weapon: weapon as WeaponKey,
        from: Number(limits.find((limit) => limit.startsWith('@'))?.slice(1) ?? 0),
        ...(hits ? { hits: Number(hits.slice(1)) } : {}),
        ...(under ? { under: Number(under.slice(1)) } : {}),
        ...(until ? { until: Number(until.slice(1)) } : {}),
        ...(limits.includes('&') ? { untilDead: true as const } : {}),
        ...(limits.includes('?') ? { otherwise: true as const } : {}),
        ...(limits.includes('/') ? { withoutFill: true as const } : {}),
        ...(limits.includes('+') ? { fullSwitch: true as const } : {}),
        ...(limits.includes('!') ? { prefire: true as const } : {}),
        ...(gate ? { gate: Number(gate.slice(1)) } : {}),
      };
    });
}

export const NYLOCAS_CALLS: Readonly<Record<NylocasRole, readonly NylocasCall[]>> = {
  melee: [
    ...DINHS_CALLS,
    ...parseCalls(`
    1 S small ayak, 1 E small sulphur x1
    4 S big ayak ! g0
    5 W big bow x1 ! g0, 2 S small sulphur x1, 5 S small sulphur
    6 E big scythe !
    7 E small sulphur
    8 S small sulphur
    9 W small sulphur
    11 W big ayak &
    12 E small scythe -9, 12 E small sulphur @10, 12 S big scythe <7
    13 S small sulphur
    14 W small sulphur
    13 E big scythe @24, 15 W small sulphur
    19 W big ayak @2, 18 S big pipe x1 @13 -14, 18 E big pipe x1 @13 -14
    20 E big scythe !
    21 S small scythe -10 !
    22 S small pipe x1 /, 22 S small scythe -10 ?, 22 S small sulphur !
    23 E split sulphur, 23 E split ayak, 23 E split pipe, 23 E big ayak x1
    24 E big scythe !
    24 W big scythe
    25 W big scythe
    26 S big scythe @10
    29 S big scythe !, 29 E small sulphur
    30 S small sulphur`),
  ],
  range: [
    CLAWS_CALL,
    ...parseCalls(`
    1 W small bow
    2 E small bow
    3 S small bow
    4 W small pipe, 5 W big bow g0
    6 S small chin, 7 S big bow !
    8 W big ayak x1 g1
    9 W big chin x1 ! g1, 9 W big pipe, 8 E small pipe
    10 W small chin, 10 S small chin
    11 W big ayak ! g1 <4
    12 W small scythe -9 +
    13 W small pipe, 13 S small pipe
    14 S small pipe, 14 S small ayak
    15 E small pipe, 14 E big pipe @15
    15 W small pipe @8, 16 W small pipe
    17 W big ayak
    19 S big ayak @2, 18 S big pipe @14, 18 E big pipe @14, 18 W big pipe @16
    20 W big scythe
    21 E small chin
    22 W big pipe x1, 22 W big scythe x2 g0 -8
    23 S big bow !, 23 W small pipe
    24 W big bow
    25 S big bow ! <18, 25 S big pipe
    27 S big pipe
    29 W small pipe x1 g1
    30 S small chin x1, 30 W big pipe @7
    31 W small pipe, 31 S small chin`),
  ],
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
    19 E big ayak @2, 19 S big ayak x2 @7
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
