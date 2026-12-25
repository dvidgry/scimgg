/** Records the parts of auto mode's own fights that the pattern book shows (`delvePatternBook.ts`). */
import { DOOM_EARTHEN_SHIELD_NPC_ID, DOOM_VOLATILE_EARTH_NPC_ID } from '../../../npcs/doom/actors';
import { type Coordinate, PrayerType, type SimulationState } from '../../../types/simulation';
import type { GuideTarget } from '../../guideClicks';
import { DOOM_BOSS_ID, DOOM_SIZE } from '../constants';
import { doomDelveInputs } from '../delveAutoplay';
import { doomDelveCues, LARVA_STYLE } from '../delveGuide';
import { DelveLearn } from '../delveLearn';
import type { DelveFrame } from '../delveRecording';
import type { DoomAttackStyle } from '../snapshot';
import { type DelveHit, doomOf, newPlayer, play } from './delvePlayer';

const PRAYS: Partial<Record<PrayerType, DoomAttackStyle>> = {
  [PrayerType.ProtectMagic]: 'magic',
  [PrayerType.ProtectRange]: 'range',
  [PrayerType.ProtectMelee]: 'melee',
};
const STYLE_NAME: Readonly<Record<DoomAttackStyle, string>> = { magic: 'magic', range: 'ranged', melee: 'melee' };
const CHARGE_NAME = {
  melee: 'He starts to charge his beam',
  shield: 'His shield starts to charge a beam',
  burrow: 'Burrowed, he starts to charge a beam',
} as const;

export interface RecordedTick extends DelveFrame {
  readonly tick: number;
  readonly pattern: string | null;
}

export interface Recording {
  readonly ticks: readonly RecordedTick[];
  readonly hits: readonly DelveHit[];
}

/** A whole fight as auto mode plays it from a clean floor. */
export function recordFight(seed: number): Recording {
  const player = newPlayer(seed, false, 'none');
  const learn = new DelveLearn();
  learn.isPlayer = false;
  const ticks: RecordedTick[] = [];
  let last: GuideTarget | null = null;
  let before: SimulationState | null = null;
  play(player, (state) => {
    const { note } = learn.view(state);
    const [cue] = doomDelveCues(state) ?? [];
    let click: DelveFrame['click'] = null;
    let prayed: DoomAttackStyle | null = null;
    for (const input of doomDelveInputs(state, last)) {
      player.send(input);
      if (input.type === 'protect') prayed = PRAYS[input.prayer] ?? null;
      if (input.type !== 'click') continue;
      last = input.target;
      click = { label: cue?.label ?? '', tile: tileOf(state, input.target) };
    }
    const { state: doom, visuals } = doomOf(state);
    const npcs = state.npcs.filter(({ alive }) => alive);
    ticks.push({
      tick: state.currentTick,
      pattern: note?.pattern ?? null,
      count: note?.count ?? 0,
      boss: npcs.find(({ id }) => id === DOOM_BOSS_ID)?.position ?? [0, 0],
      form: doom.phase,
      you: state.playerPosition,
      rocks: visuals.rocks,
      falling: [
        // Debris stays listed on the tick it lands.
        ...visuals.debris.filter(({ landTick }) => landTick > state.currentTick).map(({ tile }) => tile),
        ...(visuals.upcoming?.fallingRocks ?? []),
      ],
      eye: visuals.eye,
      trees: npcs.filter(isTree).map(({ position }) => position),
      cover: coverOf(npcs),
      larvae: npcs.flatMap(({ npcTypeId, position }) =>
        LARVA_STYLE[npcTypeId] ? [{ tile: position, style: LARVA_STYLE[npcTypeId] }] : [],
      ),
      events: before ? eventsOf(before, state, player.hits) : [],
      click,
      prayed,
      praying: (state.activePrayer && PRAYS[state.activePrayer]) ?? null,
    });
    before = structuredClone(state);
  });
  return { ticks, hits: player.hits };
}

const isTree = ({ npcTypeId }: SimulationState['npcs'][number]) => npcTypeId === DOOM_VOLATILE_EARTH_NPC_ID;

const coverOf = (npcs: SimulationState['npcs']): Coordinate | null => {
  const shield = npcs.find(({ npcTypeId }) => npcTypeId === DOOM_EARTHEN_SHIELD_NPC_ID);
  return shield ? [shield.position[0] + 1, shield.position[1] + 1] : null;
};

function tileOf({ npcs }: SimulationState, target: GuideTarget): Coordinate {
  if (target.kind === 'tile') return target.tile;
  const npc = npcs.find(({ id }) => id === target.npcId);
  if (!npc) throw new Error(`No ${target.npcId}`);
  const middle = npc.id === DOOM_BOSS_ID ? (DOOM_SIZE - 1) / 2 : 0;
  return [npc.position[0] + middle, npc.position[1] + middle];
}

function eventsOf(before: SimulationState, state: SimulationState, hits: readonly DelveHit[]): string[] {
  const { currentTick: tick } = state;
  const was = doomOf(before);
  const now = doomOf(state);
  const due = was.visuals.upcoming;
  const events: string[] = [];
  const { lastAttack, charge } = now.state;
  if (now.state.phase !== was.state.phase) {
    if (now.state.phase === 'shield') events.push('His shield is up');
    if (now.state.phase === 'burrow') events.push('He burrows');
    if (now.state.phase === 'normal') events.push('He comes up');
  }
  if (lastAttack?.launchTick === tick) {
    if (lastAttack.name === 'standard') events.push('He attacks');
    if (lastAttack.name === 'rock' && lastAttack.style) events.push(`He throws a ${STYLE_NAME[lastAttack.style]} rock`);
  }
  for (const orb of due?.orbs ?? []) if (orb.tick === tick) events.push(`A ${STYLE_NAME[orb.style]} orb lands`);
  if (due?.shatters.includes(tick)) events.push('A rock shatters and switches your prayers off');
  if (was.visuals.debris.some(({ landTick }) => landTick === tick)) events.push('A rock lands');
  if (charge && charge.kind !== was.state.charge?.kind) events.push(CHARGE_NAME[charge.kind]);
  if (was.state.charge?.kind === 'melee' && !charge) events.push('Your hit ends his charge');
  if (now.visuals.eye && !was.visuals.eye) events.push('His eye marks where he will run');
  if (due?.nextRunTick === tick) events.push('He runs');
  if (due?.slamTick === tick) events.push('He slams');
  if (due?.waves.includes(tick)) events.push('A wave lands');
  if (state.npcs.some(isTree) && !before.npcs.some(isTree)) events.push('The trees are up');
  if (coverOf(state.npcs) && !coverOf(before.npcs)) events.push('The earthen shield rises');
  for (const { id, npcTypeId } of state.npcs) {
    const style = LARVA_STYLE[npcTypeId];
    if (style && !before.npcs.some((npc) => npc.id === id)) events.push(`A ${STYLE_NAME[style]} larva drops`);
  }
  if (hits.some((hit) => hit.tick === tick && hit.source === 'DoomAcidBlood')) events.push('Acid burns you');
  return events;
}
