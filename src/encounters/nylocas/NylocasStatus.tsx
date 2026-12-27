import type { InterfaceClearArea } from '../../layout/interfaceClearArea';
import { CLIENT_CYCLES_PER_TICK } from '../../render/core/animation';
import type { EncounterInterfaceOverlayProps } from '../presentationModules';
import { NYLOCAS_WEAPONS } from './arsenal';
import type { NylocasCast } from './casts';
import { NYLOCAS_KIND } from './constants';
import type { NylocasNextCall, NylocasPublicState } from './snapshot';
import { roomTime } from './waves';
import './NylocasStatus.css';

/** "SCYTHE 12 east big", with what is particular about it. */
export function describeCall(call: NylocasNextCall): string {
  const { weapon, wave, lane, size, split, flicker, targets, why, fullSwitch, dropsIn } = call;
  if (dropsIn !== undefined) return `BE READY ${wave} splits`;
  const where = split ? `${wave} split` : `${wave} ${lane} ${size === 2 ? 'big' : 'small'}`;
  const kind = [flicker ? 'flicker' : '', targets > 1 ? (targets === 2 ? 'double' : `x${targets}`) : ''];
  return [NYLOCAS_WEAPONS[weapon].label, where, ...kind, why ? `(${why})` : '', fullSwitch ? '(full switch)' : '']
    .filter(Boolean)
    .join(' ');
}

/** "CAST Spellbook Swap to Arceuus". */
export function describeCast({ spell, choice }: NylocasCast): string {
  return `CAST ${spell}${choice ? ` to ${choice[0].toUpperCase()}${choice.slice(1)}` : ''}`;
}

function when(ticks: number): string {
  return ticks === 0 ? 'NOW' : `in ${ticks}`;
}

function roomLine({ wave, alive, cap, nextCheckTick, stalls, bossTick }: NylocasPublicState, tick: number): string {
  const parts = [`Wave ${wave}`, `${alive}/${cap} up`];
  if (nextCheckTick !== null) parts.push(`next in ${Math.max(0, nextCheckTick - tick)}`);
  if (stalls.length > 0) parts.push(`${stalls.length} ${stalls.length === 1 ? 'stall' : 'stalls'}`);
  if (bossTick !== null) parts.push(`Boss spawn ${roomTime(bossTick)}`);
  return parts.join(' · ');
}

const TOP_GAP = 8;

/** Under whatever the client draws at the top middle of the view. */
function statusTop(area: InterfaceClearArea | null | undefined): number {
  if (!area) return TOP_GAP;
  const { bounds, chrome } = area;
  const middle = bounds.x + bounds.width / 2;
  const above = chrome.filter(
    ({ x, y, width }) => x < middle && x + width > middle && y < bounds.y + bounds.height / 4,
  );
  return Math.max(bounds.y, ...above.map(({ y, height }) => y + height)) + TOP_GAP;
}

/** The room's count against its cap, and the player's call and the one after it. Click-through. */
export function NylocasStatus({
  snapshot,
  cycle,
  currentTick,
  viewSize,
  clearArea,
  showGuide,
}: EncounterInterfaceOverlayProps) {
  if (snapshot.kind !== NYLOCAS_KIND) return null;
  const { state } = snapshot;
  const { now, next, cast, calls } = state;
  const full = state.nextCheckTick !== null && state.alive >= state.cap;
  return (
    <div style={{ position: 'relative', width: viewSize?.width, height: viewSize?.height, pointerEvents: 'none' }}>
      <div className="nylocas-status" data-testid="nylocas-status" style={{ top: statusTop(clearArea) }}>
        <div className={`nylocas-status__room${full ? ' nylocas-status__room--full' : ''}`}>
          {roomLine(state, currentTick ?? Math.floor(cycle / CLIENT_CYCLES_PER_TICK))}
        </div>
        {showGuide && cast && <div className="nylocas-status__cast">{describeCast(cast)}</div>}
        {showGuide && now && (
          <div className="nylocas-status__now">
            {describeCall(now)} {when(now.dropsIn ?? now.ticks)}
          </div>
        )}
        {showGuide && next && (
          <div className="nylocas-status__next">
            {describeCall(next)} {when(next.ticks)}
          </div>
        )}
        {calls.hit + calls.missed > 0 && (
          <div className="nylocas-status__room">
            Calls {calls.hit}/{calls.hit + calls.missed}
          </div>
        )}
      </div>
    </div>
  );
}
