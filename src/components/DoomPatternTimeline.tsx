import type React from 'react';
import { useEffect, useRef } from 'react';
import type { DelveCall } from '../encounters/doom/delveCall';
import type { DelveFrame } from '../encounters/doom/delveRecording';
import { callText } from './DoomCall';
import { ProtectIcon } from './ProtectIcon';

interface DoomPatternTimelineProps {
  readonly frames: readonly DelveFrame[];
  /** The word of each frame. */
  readonly calls: readonly DelveCall[];
  readonly index: number;
  /** The last tick whose clicks and prayers are shown. */
  readonly shownUntil: number;
  readonly onPick: ((index: number) => void) | null;
}

/** A column a tick: its word in the call, what he does, and each prayer as it is clicked. */
export const DoomPatternTimeline: React.FC<DoomPatternTimelineProps> = (props) => {
  const { frames, calls, index, shownUntil, onPick } = props;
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
        <span>Call</span>
        <span>Doom</span>
        <span>Pray</span>
      </div>
      <div className="pattern-timeline__ticks" ref={ticksRef}>
        {frames.map((frame, tick) => {
          const isShown = tick <= shownUntil;
          const word = isShown ? callText(calls[tick]) : '';
          return (
            <button
              // biome-ignore lint/suspicious/noArrayIndexKey: a tick is its place in the recording.
              key={tick}
              type="button"
              className="pattern-timeline__tick"
              aria-current={tick === index ? 'step' : undefined}
              aria-label={[`Tick ${tick}`, word, ...frame.events].filter(Boolean).join(', ')}
              title={frame.events.join('. ') || undefined}
              disabled={!onPick}
              onClick={() => onPick?.(tick)}
            >
              <span className="pattern-timeline__word" data-kind={isShown ? calls[tick].kind : undefined}>
                {word}
              </span>
              <span className="pattern-timeline__him" data-is={frame.events.length > 0 ? 'event' : undefined} />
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
