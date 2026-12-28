import type { EncounterControls } from '../../core/encounters/types';
import type { MechanicsConfig } from '../../types/simulation';
import { DEFAULT_NYLOCAS_GOAL, NYLOCAS_GOALS, type NylocasGoal } from './goals';
import { LAST_WAVE } from './waves';

export type NylocasRole = 'melee' | 'range' | 'mage';
export const NYLOCAS_ROLES: readonly NylocasRole[] = ['melee', 'range', 'mage'];

/** Mechanics key: the player's role. The bots take the other two. */
export const NYLOCAS_ROLE_KEY = 'nylocasRole';
/** Mechanics key: the first wave to spawn. */
export const NYLOCAS_START_WAVE_KEY = 'nylocasStartWave';
/** Mechanics key: the teammates. Off, the player has the room alone. */
export const NYLOCAS_BOTS_KEY = 'nylocasBots';
/** Mechanics key: the boss spawn to play for. Chosen in the Nylocas Guide, and read every tick. */
export const NYLOCAS_GOAL_KEY = 'nylocasGoal';

const START_WAVES = [1, 6, 11, 16, 20, 24, 28] as const;

export function readNylocasRole(mechanics: Readonly<Partial<MechanicsConfig>>): NylocasRole {
  return NYLOCAS_ROLES.find((role) => role === mechanics[NYLOCAS_ROLE_KEY]) ?? 'melee';
}

export function readNylocasStartWave(mechanics: Readonly<Partial<MechanicsConfig>>): number {
  const wave = Number(mechanics[NYLOCAS_START_WAVE_KEY]);
  return Number.isInteger(wave) && wave >= 1 && wave <= LAST_WAVE ? wave : 1;
}

export function readNylocasGoal(mechanics: Readonly<Partial<MechanicsConfig>>): NylocasGoal {
  return NYLOCAS_GOALS.find((goal) => goal === mechanics[NYLOCAS_GOAL_KEY]) ?? DEFAULT_NYLOCAS_GOAL;
}

export function buildNylocasControls(): EncounterControls {
  return {
    defaultMechanicsConfig: {
      infiniteHealth: false,
      [NYLOCAS_ROLE_KEY]: 'melee',
      [NYLOCAS_START_WAVE_KEY]: '1',
      [NYLOCAS_BOTS_KEY]: true,
      [NYLOCAS_GOAL_KEY]: DEFAULT_NYLOCAS_GOAL,
    },
    mechanicsToggles: [
      {
        key: NYLOCAS_ROLE_KEY,
        label: 'Your role',
        setup: true,
        info: 'Bots play the other two roles. Load the matching loadout too.',
        choices: [
          { value: 'melee', label: 'Melee' },
          { value: 'range', label: 'Range' },
          { value: 'mage', label: 'Mage' },
        ],
      },
      {
        key: NYLOCAS_START_WAVE_KEY,
        label: 'Start wave',
        setup: true,
        choices: START_WAVES.map((wave) => ({ value: String(wave), label: String(wave) })),
      },
      { key: NYLOCAS_BOTS_KEY, label: 'Bot teammates', setup: true },
    ],
    debugActions: [],
  };
}
