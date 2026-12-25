import type React from 'react';
import { DOOM_ARENA_CUTS, DOOM_FLOOR, DOOM_SIZE } from '../encounters/doom/constants';
import { DELVE_MARKS, middleOf } from '../encounters/doom/delvePatternBook';
import type { DelveFrame } from '../encounters/doom/delveRecording';
import type { Coordinate } from '../types/simulation';

interface DoomPatternMapProps {
  readonly frame: DelveFrame;
  readonly before: DelveFrame | null;
  /** The click of this tick is being asked for. */
  readonly isAnswerHidden: boolean;
  /** Leaves out the letters, which would give answers away. */
  readonly areMarksHidden: boolean;
  /** Takes the player's click on a tile, while one is asked for. */
  readonly onTile: ((tile: Coordinate) => void) | null;
}

const { minX, maxX, minY, maxY } = DOOM_FLOOR;
const WIDE = maxX - minX + 1;
const HIGH = maxY - minY + 1;
/** Drawn a unit a tile, with north up. */
const left = (x: number) => x - minX;
const top = (y: number, size = 1) => maxY - y - size + 1;
const at = ([x, y]: Readonly<Coordinate>, size = 1) => ({ x: left(x), y: top(y, size), width: size, height: size });
const middle = ([x, y]: Readonly<Coordinate>) => ({ x: left(x) + 0.5, y: top(y) + 0.5 });
const keyOf = ([x, y]: Readonly<Coordinate>) => `${x},${y}`;
const FORM = { normal: 'Doom', shield: 'Shield', burrow: 'Burrowed' } as const;
const LARVA = { magic: 'Ma', range: 'Ra', melee: 'Me' } as const;

/** A tick of the fight from above. */
export const DoomPatternMap: React.FC<DoomPatternMapProps> = (props) => {
  const { frame, before, isAnswerHidden, areMarksHidden, onTile } = props;
  const { boss, form, you, rocks, falling, eye, trees, cover, larvae, events } = frame;
  const click = isAnswerHidden ? null : frame.click;
  const him = middle(middleOf(boss));
  const target = click && middle(click.tile);
  const isWave = events.includes('A wave lands');
  const hasRun = before !== null && keyOf(before.boss) !== keyOf(boss);

  const pick = (event: React.MouseEvent<SVGSVGElement>) => {
    const { x, y, width, height } = event.currentTarget.getBoundingClientRect();
    const column = Math.floor(((event.clientX - x) / width) * WIDE);
    const row = Math.floor(((event.clientY - y) / height) * HIGH);
    onTile?.([minX + Math.min(WIDE - 1, Math.max(0, column)), maxY - Math.min(HIGH - 1, Math.max(0, row))]);
  };

  return (
    /* biome-ignore lint/a11y/useKeyWithClickEvents: the map is a picture of 623 tiles; what it asks is a test of pointing at one. */
    <svg
      className="pattern-map"
      viewBox={`0 0 ${WIDE} ${HIGH}`}
      role="img"
      aria-label={`The arena on ${frame.count}`}
      data-asking={onTile ? '' : undefined}
      data-wave={isWave ? '' : undefined}
      onClick={onTile ? pick : undefined}
    >
      <rect className="pattern-map__floor" width={WIDE} height={HIGH} />
      {DOOM_ARENA_CUTS.map((tile) => (
        <rect key={keyOf(tile)} className="pattern-map__cut" {...at(tile)} />
      ))}
      <path
        className="pattern-map__grid"
        d={[
          ...Array.from({ length: WIDE - 1 }, (_, line) => `M${line + 1} 0V${HIGH}`),
          ...Array.from({ length: HIGH - 1 }, (_, line) => `M0 ${line + 1}H${WIDE}`),
        ].join('')}
      />
      {falling.map((tile) => (
        <rect key={keyOf(tile)} className="pattern-map__falling" {...at(tile)} />
      ))}
      {!areMarksHidden &&
        DELVE_MARKS.map(({ label, tiles }) => (
          <g key={label} className="pattern-map__mark">
            {tiles.map((tile) => (
              <rect key={keyOf(tile)} {...at(tile)} />
            ))}
          </g>
        ))}
      {rocks.map((tile) => (
        <rect key={keyOf(tile)} className="pattern-map__rock" {...at(tile)} />
      ))}
      {trees.map((tile) => (
        <circle key={keyOf(tile)} className="pattern-map__tree" cx={middle(tile).x} cy={middle(tile).y} r={0.38} />
      ))}
      {hasRun && before && (
        <line
          className="pattern-map__run"
          x1={middle(middleOf(before.boss)).x}
          y1={middle(middleOf(before.boss)).y}
          x2={him.x}
          y2={him.y}
        />
      )}
      <rect className="pattern-map__boss" data-form={form} {...at(boss, DOOM_SIZE)} />
      <text className="pattern-map__name" x={him.x} y={him.y}>
        {FORM[form]}
      </text>
      {eye && (
        <>
          <line className="pattern-map__aim" x1={him.x} y1={him.y} x2={middle(eye).x} y2={middle(eye).y} />
          <circle className="pattern-map__eye" cx={middle(eye).x} cy={middle(eye).y} r={0.6} />
        </>
      )}
      {cover && <rect className="pattern-map__cover" {...at([cover[0] - 1, cover[1] - 1], 3)} />}
      {larvae.map(({ tile, style }, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: two larvae can share a tile and a style.
        <g key={index}>
          <rect className="pattern-map__larva" data-style={style} {...at(tile)} />
          <text className="pattern-map__letter" x={middle(tile).x} y={middle(tile).y}>
            {LARVA[style]}
          </text>
        </g>
      ))}
      {!areMarksHidden &&
        DELVE_MARKS.map(({ label, tiles }) => {
          const { x, y } = middle(tiles[Math.floor(tiles.length / 2)]);
          return (
            <text key={label} className="pattern-map__label" x={x} y={y}>
              {label}
            </text>
          );
        })}
      {target && (
        <>
          <line className="pattern-map__path" x1={middle(you).x} y1={middle(you).y} x2={target.x} y2={target.y} />
          <circle className="pattern-map__click" cx={target.x} cy={target.y} r={0.75} />
        </>
      )}
      <circle className="pattern-map__you" cx={middle(you).x} cy={middle(you).y} r={0.42} />
    </svg>
  );
};
