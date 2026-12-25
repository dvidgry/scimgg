import { useCallback, useMemo, useRef } from 'react';
import type { GhostMouseProps } from '../components/GhostMouse';
import type { GhostMousePlan } from '../components/ghostMouseMotion';
import type { TickProgressStore } from '../core/tickProgressStore';
import type { GodflyInput } from '../encounters/yamaP3/godflyAutoplay';
import type { WorldToClient } from '../render/components/worldToClient';
import type { PointerPanel, PointerTarget } from '../training/pointer';
import type { SimulationState } from '../types/simulation';
import { createPointerTargetResolver, displayedTickOf } from './trainingPointer';

interface UseGhostMouseParams {
  readonly worldToClient: () => WorldToClient | null;
  readonly tickProgress: TickProgressStore;
  readonly simulationState: SimulationState;
  readonly openPanel: (panel: PointerPanel) => void;
  readonly tickMs: number;
}

/** Off the middle of a tile or a target, where the guides count down to the click. */
const BESIDE_COUNTDOWN = { x: 10, y: 8 };

type GuideTarget = Extract<GodflyInput, { type: 'click' }>['target'];

/** A guide's auto mode as a mouse: `show` each tick it plays, and mount `GhostMouse` with `props`. */
export function useGhostMouse({
  worldToClient,
  tickProgress,
  simulationState,
  openPanel,
  tickMs,
}: UseGhostMouseParams) {
  const planRef = useRef<GhostMousePlan | null>(null);
  const stateRef = useRef(simulationState);
  stateRef.current = simulationState;

  const show = useCallback((inputs: readonly GodflyInput[], next: GuideTarget | null) => {
    planRef.current = { clicks: inputs.map(controlOf), next: next && guideTarget(next) };
  }, []);
  const props = useMemo<GhostMouseProps>(() => {
    const middleOf = createPointerTargetResolver({
      worldToClient,
      sceneState: () => stateRef.current,
      sceneFraction: () => {
        const { currentTick } = stateRef.current;
        return (displayedTickOf(currentTick, tickProgress.getSnapshot()) ?? currentTick) - currentTick;
      },
      // No guide clicks scenery.
      objects: () => [],
      root: document,
    });
    return {
      getPlan: () => planRef.current,
      resolve: (target) => {
        const middle = middleOf(target);
        if (!middle || (target.kind !== 'tile' && target.kind !== 'npc')) return middle;
        return { x: middle.x + BESIDE_COUNTDOWN.x, y: middle.y + BESIDE_COUNTDOWN.y };
      },
      openPanel,
      tickMs,
    };
  }, [worldToClient, tickProgress, openPanel, tickMs]);
  return { show, props };
}

/** The control a player would click to make `input`. */
export function controlOf(input: GodflyInput): PointerTarget {
  switch (input.type) {
    case 'castMarkOfDarkness':
      return { kind: 'spell', panel: 'spellbook', spell: 'Mark of Darkness', on: null };
    case 'protect':
    case 'boost':
      return { kind: 'prayer', panel: 'prayer', prayer: input.prayer };
    case 'attackStyle':
      return { kind: 'attack-style', panel: 'combat', index: input.index };
    case 'special':
      return { kind: 'special-attack', control: 'orb' };
    case 'use':
    case 'equip':
      return {
        kind: 'inventory-slot',
        panel: 'inventory',
        slot: input.inventoryIndex,
        item: input.type === 'equip' ? input.itemId : null,
      };
    case 'click':
      return guideTarget(input.target);
  }
}

function guideTarget(target: GuideTarget): PointerTarget {
  return target.kind === 'npc' ? { kind: 'npc', actorId: target.npcId } : target;
}
