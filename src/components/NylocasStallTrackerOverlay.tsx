import type React from 'react';
import { NYLOCAS_KIND } from '../encounters/nylocas/constants';
import { capBeforeWave } from '../encounters/nylocas/waves';
import type { UIPosition } from '../hooks/usePersistedSettings';
import type { SimulationState } from '../types/simulation';
import type { ExclusionRect } from './DraggablePanel';
import { DraggablePanel } from './DraggablePanel';
import './NylocasStallTrackerOverlay.css';

/**
 * The Nylocas' stalls as RuneLite's Nyloer lists them (EIKOOT/nyloer 9b400ec, stats/StatsHandler.java and
 * ui/NyloerSidePanel.java): the wave the room was on, how many were up against the cap, and the count so far. Over
 * them, how many are up now against the cap the next wave is checked with.
 */
export const NYLOCAS_STALL_TRACKER_WIDTH = 152;
/** The latest that are listed. The window is click-through, so it cannot be scrolled; Total still counts them all. */
const SHOWN_STALLS = 6;
/** With NylocasStallTrackerOverlay.css: what is over the rows, and each row's height. */
const HEAD_HEIGHT = 104;
const ROW_HEIGHT = 18;
/** At its tallest. It grows as stalls come, so it covers no more of the room than it has to say. */
export const NYLOCAS_STALL_TRACKER_MAX_HEIGHT = HEAD_HEIGHT + SHOWN_STALLS * ROW_HEIGHT;

/** In the corner under the top buttons, clear of the room. */
const DEFAULT_POSITION: UIPosition = { x: 8, y: 48, anchorX: 'left', anchorY: 'top' };

interface NylocasStallTrackerOverlayProps {
  overlayScale?: number;
  enabled: boolean;
  encounter: SimulationState['encounter'];
  /** Persisted panel position; null or absent = the default slot. */
  position?: UIPosition | null;
  onPositionChange?: (position: UIPosition) => void;
  /** Mobile layout: pinned in ordinary play (see mobileLayoutEdit). */
  locked?: boolean;
  /** Mobile layout's "Edit layout": dragged by a plain press, touch included. */
  editDrag?: boolean;
  viewportWidth?: number;
  viewportHeight?: number;
  exclusionRects?: ExclusionRect[];
}

export const NylocasStallTrackerOverlay: React.FC<NylocasStallTrackerOverlayProps> = ({
  overlayScale = 1,
  enabled,
  encounter,
  position,
  onPositionChange,
  locked,
  editDrag,
  viewportWidth,
  viewportHeight,
  exclusionRects,
}) => {
  if (!enabled || encounter?.kind !== NYLOCAS_KIND) return null;
  const { alive, cap, nextCheckTick, stalls } = encounter.state;
  // Nothing is held up once wave 31 is in.
  const full = nextCheckTick !== null && alive >= cap;
  const rows = stalls
    .map((stall, index) => ({
      total: index + 1,
      // The room's clock names the wave held up; Nyloer names the one before it, the last to have spawned.
      wave: stall.wave - 1,
      alive: `${stall.alive}/${capBeforeWave(stall.wave)}`,
    }))
    .slice(-SHOWN_STALLS);

  return (
    <DraggablePanel
      defaultPosition={DEFAULT_POSITION}
      position={position ?? undefined}
      width={NYLOCAS_STALL_TRACKER_WIDTH}
      height={HEAD_HEIGHT + rows.length * ROW_HEIGHT}
      scale={overlayScale}
      // Sized by Auto alone: the wheel resize over it is taken and does nothing, so it never
      // reaches the camera or a panel underneath.
      scaleLocked
      onPositionChange={onPositionChange}
      locked={locked}
      editDrag={editDrag}
      viewportWidth={viewportWidth}
      viewportHeight={viewportHeight}
      exclusionRects={exclusionRects}
      pointerPassthrough
      layoutHintLabel="Stall Tracker"
      dataTutorial="nylocas-stall-tracker"
    >
      <section className="nylocas-stalls" aria-label="Nylocas Stall Tracker">
        <span className="nylocas-stalls__title">Stalls</span>
        <div className="nylocas-stalls__room">
          <span className={`nylocas-stalls__count${full ? ' nylocas-stalls__count--full' : ''}`}>
            {alive}/{cap}
          </span>
          <span className="nylocas-stalls__label">up</span>
        </div>
        <table className="nylocas-stalls__table">
          <thead>
            <tr>
              <th>Wave</th>
              <th>Alive</th>
              <th>Total</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.total}>
                <td>{row.wave}</td>
                <td>{row.alive}</td>
                <td>{row.total}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </DraggablePanel>
  );
};
