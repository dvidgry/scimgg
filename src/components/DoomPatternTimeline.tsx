import type React from 'react';
import { useEffect, useRef } from 'react';
import type { DelveFrame } from '../encounters/doom/delveRecording';
import { ProtectIcon } from './ProtectIcon';

interface DoomPatternTimelineProps {
  readonly frames: readonly DelveFrame[];
  readonly index: number;
  /** The last tick whose clicks and prayers are shown. */
  readonly shownUntil: number;
  readonly onPick: ((index: number) => void) | null;
}

/** What the player does in a tick: a click, a walk already clicked, or nothing. */
function doing(frame: DelveFrame, next: DelveFrame | undefined): 'click' | 'move' | 'wait' {
  if (frame.click) return 'click';
  return next && (next.you[0] !== frame.you[0] || next.you[1] !== frame.you[1]) ? 'move' : 'wait';
}
const DOING = { click: 'click', move: 'on the way', wait: 'wait' } as const;

/** A column a tick: what he does, what the player clicks and how long they wait, and each prayer as it is clicked. */
export const DoomPatternTimeline: React.FC<DoomPatternTimelineProps> = ({ frames, index, shownUntil, onPick }) => {
  const ticksRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const ticks = ticksRef.current;
    const now = ticks?.children[index];
    if (!ticks || !(now instanceof HTMLElement)) return;
    // By hand: `scrollIntoView` would move the page under the timeline as well.
    ticks.scrollLeft = now.offsetLeft - ticks.offsetLeft - ticks.clientWidth / 2;
  }, [index]);

  return (
    <div className="pattern-timeline">
      <div className="pattern-timeline__lanes">
        <span>Count</span>
        <span>Doom</span>
        <span>You</span>
        <span>Pray</span>
      </div>
      <div className="pattern-timeline__ticks" ref={ticksRef}>
        {frames.map((frame, tick) => {
          const isShown = tick <= shownUntil;
          const you = isShown ? doing(frame, frames[tick + 1]) : null;
          return (
            <button
              // biome-ignore lint/suspicious/noArrayIndexKey: a tick is its place in the recording.
              key={tick}
              type="button"
              className="pattern-timeline__tick"
              aria-current={tick === index ? 'step' : undefined}
              aria-label={[frame.count, ...frame.events, you && DOING[you]].filter((part) => part !== null).join(', ')}
              title={frame.events.join('. ') || undefined}
              disabled={!onPick}
              onClick={() => onPick?.(tick)}
            >
              <span className="pattern-timeline__count">{frame.count}</span>
              <span className="pattern-timeline__him" data-is={frame.events.length > 0 ? 'event' : undefined} />
              <span className="pattern-timeline__you" data-is={you ?? undefined} />
              <span className="pattern-timeline__pray">
                {isShown && frame.prayed && <ProtectIcon style={frame.prayed} />}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
