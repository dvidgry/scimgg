import { beforeEach, describe, expect, it } from 'vitest';
import type { PointerPanel, PointerTarget } from '../../training/pointer';
import { PrayerType } from '../../types/simulation';
import { GhostMouseMotion, type GhostMousePlan, type GhostMousePress, type Point } from '../ghostMouseMotion';

const TICK = 600;
const FRAME = 16;

const HAND: PointerTarget = { kind: 'npc', actorId: 'hand' };
const TILE: PointerTarget = { kind: 'tile', tile: [31, 48] };
const OTHER_TILE: PointerTarget = { kind: 'tile', tile: [31, 50] };
const PRAYER: PointerTarget = { kind: 'prayer', panel: 'prayer', prayer: PrayerType.Augury };
const slot = (index: number): PointerTarget => ({
  kind: 'inventory-slot',
  panel: 'inventory',
  slot: index,
  item: null,
});

describe('GhostMouseMotion', () => {
  let motion: GhostMouseMotion;
  let now: number;
  let openTab: PointerPanel;
  let opened: PointerPanel[];
  let places: Map<PointerTarget, Point>;
  beforeEach(() => {
    motion = new GhostMouseMotion();
    now = 0;
    openTab = 'inventory';
    opened = [];
    places = new Map<PointerTarget, Point>([
      [HAND, { x: 300, y: 200 }],
      [TILE, { x: 600, y: 500 }],
      [OTHER_TILE, { x: 100, y: 600 }],
    ]);
  });

  const open = (panel: PointerPanel) => {
    openTab = panel;
    opened.push(panel);
  };
  const resolve = (target: PointerTarget): Point | null => {
    if (target.kind === 'panel-tab') return { x: 900, y: 880 };
    if ('panel' in target && target.panel !== openTab) return null;
    if (target.kind === 'inventory-slot') return { x: 900 + target.slot * 40, y: 600 };
    if (target.kind === 'prayer') return { x: 950, y: 650 };
    return places.get(target) ?? null;
  };

  /** Plays `plan` for a tick. */
  function play(plan: GhostMousePlan, ms = TICK, tickMs = TICK, spread = 0) {
    const presses: (GhostMousePress & { at: number })[] = [];
    const path: (Point | null)[] = [];
    const start = now;
    for (; now < start + ms; now += FRAME) {
      const frame = motion.frame(plan, now, { resolve, openPanel: open, tickMs, spread: () => spread });
      presses.push(...frame.presses.map((press) => ({ ...press, at: now - start })));
      path.push(frame.position);
    }
    return { presses, path, end: path.at(-1) };
  }

  it('waits on the next click, and makes it the moment its tick shows', () => {
    const waiting = play({ clicks: [HAND], next: TILE }, 2 * TICK);
    expect(waiting.presses.map(({ target }) => target)).toEqual([HAND]);
    expect(waiting.end).toEqual({ x: 600, y: 500 });
    expect(play({ clicks: [TILE], next: HAND }).presses).toMatchObject([{ target: TILE, x: 600, y: 500, at: 0 }]);
  });

  it("makes all of a tick's clicks in it, in order, however many", () => {
    play({ clicks: [], next: HAND });
    const clicks = [...[0, 1, 2, 3, 4, 5, 6].map(slot), PRAYER, HAND];
    const { presses } = play({ clicks, next: TILE });
    expect(presses.map(({ target }) => target)).toEqual(clicks);
    // Not all at once.
    expect(new Set(presses.map(({ at }) => at)).size).toBeGreaterThan(6);
  });

  it('is as quick as a faster game needs', () => {
    play({ clicks: [], next: HAND });
    const { presses } = play({ clicks: [slot(0), slot(5), TILE], next: null }, TICK / 2, TICK / 2);
    expect(presses).toHaveLength(3);
  });

  it('opens a closed panel by its key, never going to its tab, and leaves an open one', () => {
    const { presses, path } = play({ clicks: [slot(1), PRAYER, slot(2)], next: null });
    expect(presses.map(({ target }) => target)).toEqual([slot(1), PRAYER, slot(2)]);
    expect(opened).toEqual(['prayer', 'inventory']);
    // The tabs are at y 880: it goes straight between the controls, at 600 and 650.
    for (const at of path) expect(at?.y).toBeLessThanOrEqual(650);
  });

  it('opens the panel of a prayer it is to click next and waits on it, a moment after seeing it is wanted', () => {
    play({ clicks: [], next: HAND });
    const { path, presses } = play({ clicks: [], next: PRAYER });
    expect(opened).toEqual(['prayer']);
    expect(path[Math.floor(180 / FRAME)]).toEqual({ x: 300, y: 200 });
    expect(path.at(-1)).toEqual({ x: 950, y: 650 });
    expect(presses).toEqual([]);
    expect(play({ clicks: [PRAYER], next: null }).presses).toMatchObject([{ target: PRAYER, at: 0 }]);
  });

  it('finishes what a slow tick left, before the next tick’s clicks', () => {
    const slow = { clicks: [slot(0), PRAYER, slot(3)], next: null };
    const shown = [0, 200, 400].flatMap((at) => {
      now = at;
      return motion.frame(slow, now, { resolve, openPanel: open, tickMs: TICK }).presses;
    });
    now = TICK;
    const { presses } = play({ clicks: [HAND], next: null });
    const targets = [...shown, ...presses].map(({ target }) => target);
    expect(targets).toEqual([slot(0), PRAYER, slot(3), HAND]);
    expect(presses.length).toBeGreaterThan(1);
  });

  it('gives a panel a few frames to open, however slow they are', () => {
    let isDrawn = false;
    const drawn = (target: PointerTarget) => (target.kind === 'prayer' && !isDrawn ? null : resolve(target));
    const plan = { clicks: [PRAYER], next: null };
    const targets: PointerTarget[] = [];
    for (let frame = 0; frame < 8; frame++) {
      isDrawn = frame > 4;
      const { presses } = motion.frame(plan, frame * 200, { resolve: drawn, openPanel: open, tickMs: TICK });
      targets.push(...presses.map(({ target }) => target));
    }
    expect(targets.at(-1)).toEqual(PRAYER);
  });

  it('turns to a changed plan from where it is, without a jump', () => {
    play({ clicks: [], next: HAND });
    const { end: midway } = play({ clicks: [], next: TILE }, 200);
    expect(midway).not.toEqual({ x: 600, y: 500 });
    const { path, end } = play({ clicks: [], next: OTHER_TILE }, 2 * TICK);
    expect(path[0]).toEqual(midway);
    expect(end).toEqual({ x: 100, y: 600 });
  });

  it('swings a little to the side over a long move, slowing onto the target', () => {
    const swings = Array.from({ length: 6 }, (_, at) => {
      const [from, to] = at % 2 === 0 ? [HAND, TILE] : [TILE, HAND];
      play({ clicks: [], next: from }, 2 * TICK);
      const { path } = play({ clicks: [], next: to }, 2 * TICK);
      const [a, b] = [places.get(from)!, places.get(to)!];
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      expect(path.at(-1)).toEqual(b);
      const moving = path.filter((point) => point && (point.x !== b.x || point.y !== b.y)) as Point[];
      const gone = moving.map((point) => Math.hypot(point.x - a.x, point.y - a.y) / length);
      expect(gone[Math.floor(gone.length / 2)]).toBeGreaterThan(0.55);
      return Math.max(...moving.map((p) => Math.abs((p.x - a.x) * (b.y - a.y) - (p.y - a.y) * (b.x - a.x)) / length));
    });
    expect(Math.max(...swings)).toBeGreaterThan(8);
    expect(Math.max(...swings)).toBeLessThanOrEqual(45);
    expect(new Set(swings.map(Math.round)).size).toBeGreaterThan(2);
  });

  it('clicks a different spot on a target each time, no further off than its spread', () => {
    const spots = Array.from({ length: 5 }, () => {
      play({ clicks: [], next: TILE }, 2 * TICK, TICK, 6);
      const [press] = play({ clicks: [HAND], next: null }, TICK, TICK, 6).presses;
      return Math.hypot(press.x - 300, press.y - 200);
    });
    expect(Math.max(...spots)).toBeLessThanOrEqual(6);
    expect(new Set(spots).size).toBe(5);
  });

  it('stays on a target the camera moves', () => {
    play({ clicks: [], next: TILE }, 2 * TICK);
    places.set(TILE, { x: 640, y: 450 });
    expect(play({ clicks: [], next: TILE }, FRAME).end).toEqual({ x: 640, y: 450 });
  });

  it('skips a click with nowhere to show it, and waits where it is for a target out of view', () => {
    play({ clicks: [], next: HAND });
    places.delete(TILE);
    const { presses, end } = play({ clicks: [TILE, HAND], next: TILE });
    expect(presses.map(({ target }) => target)).toEqual([HAND]);
    expect(end).toEqual({ x: 300, y: 200 });
  });
});
