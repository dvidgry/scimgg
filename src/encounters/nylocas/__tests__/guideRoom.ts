/** Rooms played by the Nylocas Guide's auto mode, its inputs sent to the engine as the app's handlers do. */
import { SimulationEngine } from '../../../core/SimulationEngine';
import { EQUIPMENT_PRESETS } from '../../../data/playerPresets';
import { DEATH_CHARGE_SPELL, isLunarSpell } from '../../../data/spellRunes';
import type { ObjTypeLoader } from '../../../rs/config/objtype/ObjTypeLoader';
import { createEmptyCombatSupplies } from '../../../types/encounterLoadout';
import type { Coordinate, SimulationState } from '../../../types/simulation';
import type { GuideTarget } from '../../guideClicks';
import { NYLOCAS_KIND } from '../constants';
import { NYLOCAS_GOAL_KEY, NYLOCAS_ROLE_KEY, type NylocasRole } from '../controls';
import { DEFAULT_NYLOCAS_GOAL, type NylocasGoal } from '../goals';
import { NylocasEncounter } from '../NylocasEncounter';
import { type NylocasGuideInput, nylocasGuideInputs } from '../nylocasAutoplay';
import type { NylocasPublicState } from '../snapshot';

const ROOM_LIMIT = 420;

export function nylocasOf({ encounter }: SimulationState): NylocasPublicState {
  if (encounter.kind !== NYLOCAS_KIND) throw new TypeError('Not a Nylocas room');
  return encounter.state;
}

export interface GuideRoom {
  readonly outcome: string;
  readonly room: NylocasPublicState;
  readonly lowestHp: number;
  readonly lowestPrayer: number;
  readonly eaten: number;
}

export function playGuideRoom(
  objTypeLoader: ObjTypeLoader,
  role: NylocasRole,
  seed: number,
  onTick?: (state: SimulationState, inputs: readonly NylocasGuideInput[]) => void,
  loadout: keyof typeof EQUIPMENT_PRESETS.nylocas = role,
  goal: NylocasGoal = DEFAULT_NYLOCAS_GOAL,
): GuideRoom {
  const preset = EQUIPMENT_PRESETS.nylocas[loadout];
  const mechanics = { [NYLOCAS_ROLE_KEY]: role, [NYLOCAS_GOAL_KEY]: goal };
  const encounter = new NylocasEncounter({}, seed);
  encounter.configureRunStart(mechanics);
  const engine = new SimulationEngine({ encounter, startPos: [32, 25], objTypeLoader, combatSeed: seed, mechanics });
  engine.setEquipment(preset.equipment);
  engine.setInventory(preset.inventory);
  engine.setCombatSupplies({ ...createEmptyCombatSupplies(), ...preset.supplies });
  engine.applyPrepotEffects();
  let walkTarget: Coordinate | null = null;
  let lastClick: GuideTarget | null = null;
  let lowestHp = Number.POSITIVE_INFINITY;
  let lowestPrayer = Number.POSITIVE_INFINITY;
  let eaten = 0;
  while (engine.currentTick < ROOM_LIMIT) {
    const state = engine.getState();
    lowestHp = Math.min(lowestHp, state.playerHP);
    lowestPrayer = Math.min(lowestPrayer, state.prayerState.points);
    if (state.encounterOutcome.phase !== 'active') break;
    const inputs = nylocasGuideInputs(state, lastClick);
    onTick?.(state, inputs);
    for (const input of inputs) {
      if (input.type === 'protect') engine.applyAction({ type: 'protectionPrayer', prayer: input.prayer });
      else if (input.type === 'boost') engine.applyAction({ type: 'offensivePrayer', prayer: input.prayer });
      else if (input.type === 'special') engine.applyAction({ type: 'specialAttackToggle' });
      else if (input.type === 'cast') {
        const { spell, choice } = input;
        if (isLunarSpell(spell)) engine.applyAction({ type: 'castLunar', spellName: spell, choice });
        else if (spell === DEATH_CHARGE_SPELL) engine.applyAction({ type: 'castDeathCharge' });
        else engine.applyAction({ type: 'castThrall', spellName: spell });
      } else if (input.type === 'use') {
        eaten++;
        engine.applyAction({ type: 'itemAction', inventoryIndex: input.inventoryIndex });
      } else if (input.type === 'equip') {
        const { inventoryIndex, itemId } = input;
        const slot = engine.getItemEquipSlot(itemId);
        if (slot === null) throw new Error(`Item ${itemId} cannot be worn`);
        engine.applyAction({ type: 'equipFromInventory', inventoryIndex, itemId, slot });
      } else {
        const { target } = input;
        lastClick = target;
        engine.applyAction({ type: 'attackTarget', targetId: target.kind === 'npc' ? target.npcId : null });
        walkTarget = target.kind === 'tile' ? target.tile : null;
      }
    }
    const before = engine.currentTick;
    engine.advanceTick(walkTarget ?? state.playerPosition);
    if (engine.currentTick === before) break;
    const at = engine.getState().playerPosition;
    if (engine.didLastTickDiscardWalkTarget() || (walkTarget && at[0] === walkTarget[0] && at[1] === walkTarget[1])) {
      walkTarget = null;
    }
  }
  const state = engine.getState();
  return { outcome: state.encounterOutcome.phase, room: nylocasOf(state), lowestHp, lowestPrayer, eaten };
}
