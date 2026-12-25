import { NYLOCAS_BOT_GEAR, NYLOCAS_WEAPONS, type WeaponKey } from '../../encounters/nylocas/arsenal';
import { BARRAGE_SPELL } from '../../encounters/nylocas/botVisuals';
import { NYLOCAS_KIND } from '../../encounters/nylocas/constants';
import type { NylocasRole } from '../../encounters/nylocas/controls';
import { nylocasGuideCues } from '../../encounters/nylocas/nylocasAutoplay';
import type { NylocasBotState, NylocasMark } from '../../encounters/nylocas/snapshot';
import { nylocasNumber } from '../../encounters/nylocas/waves';
import type { PlayerEquipment } from '../../rs/model/PlayerModelLoader';
import type { SimulationState } from '../../types/simulation';
import { type GhostActorInput, type GhostFrame, ghostAnimationCues } from '../ghost/ghostActorInput';
import { configureEncounterScene } from './encounterSceneBuilder';
import { SceneCompositor } from './SceneCompositor';
import type { SceneBuilderFactory } from './sceneBuilderFactory';
import type { ClickCue, NpcMark, SceneOptions } from './types';

export const NYLOCAS_MARK_COLORS = { now: '#00ff00', soon: '#ffd400', leave: '#8c8c8c', other: '#ffffff' } as const;

const BOT_LABELS: Readonly<Record<NylocasRole, string>> = { melee: 'Melee', range: 'Range', mage: 'Mage' };
/** Enough for the longest attack clip to play out after the tick that started it. */
const KEPT_FRAMES = 8;

/**
 * Green is the player's hit, with the weapon to use, solid once it can be made; yellow is the one after it; grey will go
 * on its own. Every one has its number over it, and a teammate's or nobody's only that, so that everything outlined is the
 * player's.
 */
export function nylocasMarks(marks: readonly NylocasMark[]): NpcMark[] {
  return marks.map((mark): NpcMark => {
    const { npcId, kind, weapon, ticks, target } = mark;
    const number = nylocasNumber(mark);
    if (kind === 'mate' || kind === 'other') {
      return { npcId, color: NYLOCAS_MARK_COLORS.other, clickbox: false, label: number, quiet: true };
    }
    if (kind === 'leave') return { npcId, color: NYLOCAS_MARK_COLORS.leave, clickbox: false, label: number };
    const words = target && weapon ? [number, NYLOCAS_WEAPONS[weapon].label] : [number];
    if (target && ticks > 0) words.push(`in ${ticks}`);
    return {
      npcId,
      color: kind === 'now' ? NYLOCAS_MARK_COLORS.now : NYLOCAS_MARK_COLORS.soon,
      clickbox: kind === 'now' && target && ticks === 0,
      label: words.join(' '),
    };
  });
}

/** The bot's gear with the weapon in hand; its armour stays. */
function botEquipment(role: NylocasRole, weapon: WeaponKey): PlayerEquipment {
  const { shield, ...worn } = NYLOCAS_BOT_GEAR[role];
  const oneHanded = weapon === 'ayak' || weapon === 'barrage';
  return { ...worn, weapon: NYLOCAS_WEAPONS[weapon].itemId, ...(oneHanded && shield ? { shield } : {}) };
}

function attackEvent(weapon: WeaponKey, targetId: string, tick: number) {
  const { style, itemId, specialEnergy } = NYLOCAS_WEAPONS[weapon];
  return {
    type: 'attack_started',
    tick,
    // The clip is read as the player's own, from the weapon.
    sourceId: 'player',
    targetId,
    style: style === 'mage' ? 'magic' : style,
    attackKind: style === 'mage' ? 'magic_air' : style === 'range' ? 'range_arrow' : 'melee_slash',
    weaponId: itemId,
    ...(weapon === 'barrage' ? { spellId: BARRAGE_SPELL } : {}),
    ...(specialEnergy ? { usingSpecialAttack: true } : {}),
  };
}

export function botFrame(bot: NylocasBotState, tick: number, equipment: PlayerEquipment): GhostFrame {
  return {
    tick,
    previousTile: bot.previousTile,
    tile: bot.tile,
    path: bot.path,
    facing: bot.facing,
    running: bot.path.length > 1,
    attackTarget: bot.attackedId,
    equipment,
    overheadPrayer: null,
    cues: bot.attackedId ? ghostAnimationCues([attackEvent(bot.weapon, bot.attackedId, tick)], equipment) : [],
    clicks: [],
  };
}

/** The common scene plus the bots' bodies and the marks on what the player should hit. */
export class NylocasSceneCompositor extends SceneCompositor {
  private readonly gear = new Map<string, PlayerEquipment>();
  private drawn: {
    readonly bots: readonly NylocasBotState[];
    readonly tick: number;
    readonly inputs: readonly GhostActorInput[];
  } | null = null;

  protected override npcMarks({ encounter }: SimulationState, options: SceneOptions): readonly NpcMark[] {
    return options.showNylocasGuide && encounter.kind === NYLOCAS_KIND ? nylocasMarks(encounter.state.marks) : [];
  }

  /** The tile to wait on, until the marked one can be hit. */
  protected override clickCues(state: SimulationState, options: SceneOptions): readonly ClickCue[] | null {
    const cues = options.showNylocasGuide ? nylocasGuideCues(state) : null;
    const tiles = (cues ?? []).filter(({ target }) => target.kind === 'tile');
    return tiles.length > 0 ? tiles : null;
  }

  /** Rebuilt once a tick, each body from the ticks shown since the last jump. */
  protected override companions({ encounter, currentTick }: SimulationState): readonly GhostActorInput[] {
    if (encounter.kind !== NYLOCAS_KIND) return [];
    const { bots } = encounter.state;
    if (this.drawn?.tick === currentTick && this.drawn.bots === bots) return this.drawn.inputs;
    const before = this.drawn?.tick === currentTick - 1 ? this.drawn.inputs : [];
    const inputs = bots.map((bot): GhostActorInput => {
      const identity = `nylocas-${bot.role}`;
      const frames = before.find((input) => input.identity === identity)?.frames ?? [];
      return {
        identity,
        frames: [...frames.slice(1 - KEPT_FRAMES), botFrame(bot, currentTick, this.equipmentFor(bot))],
        tickOffset: 0,
        visible: true,
        opacity: 1,
        label: BOT_LABELS[bot.role],
      };
    });
    this.drawn = { bots, tick: currentTick, inputs };
    return inputs;
  }

  private equipmentFor({ role, weapon }: NylocasBotState): PlayerEquipment {
    const key = `${role}-${weapon}`;
    const equipment = this.gear.get(key) ?? botEquipment(role, weapon);
    this.gear.set(key, equipment);
    return equipment;
  }
}

export const createNylocasSceneBuilder: SceneBuilderFactory = (options) =>
  configureEncounterScene(new NylocasSceneCompositor(), options);
