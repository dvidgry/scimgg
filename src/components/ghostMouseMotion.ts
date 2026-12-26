import { panelOf, travelTicks } from '../training/components/pointerModel';
import type { PointerPanel, PointerTarget } from '../training/pointer';
import { OSRS_TICK_MS } from '../types/simulation';

export interface Point {
  readonly x: number;
  readonly y: number;
}

/** What an auto mode does while one tick shows. A new object for each tick played. */
export interface GhostMousePlan {
  /** What it clicks, in order. */
  readonly clicks: readonly PointerTarget[];
  /** What it clicks on a later tick, to wait on; null to stay where it is. */
  readonly next: PointerTarget | null;
}

export interface GhostMouseSources {
  /** Where a target is on screen now, or null while it is not. */
  readonly resolve: (target: PointerTarget) => Point | null;
  /** Opens a side-panel tab as its F-key does: the mouse does not go to the tab. */
  readonly openPanel: (panel: PointerPanel) => void;
  readonly tickMs: number;
  /** How far from a target's point its clicks may land, in pixels; absent, on it. */
  readonly spread?: (target: PointerTarget) => number;
}

/** A click as it lands, where it lands. */
export interface GhostMousePress extends Point {
  readonly target: PointerTarget;
}

interface Leg {
  readonly target: PointerTarget;
  readonly from: Point;
  readonly start: number;
  readonly duration: number;
  /** Where on the target it goes, from its point. */
  readonly aim: Point;
  /** How far to the side of the straight line it swings, in pixels. */
  readonly swing: number;
}

/** The part of a tick its clicks are made in, however many there are. */
const CLICKS_SHARE = 0.8;
/** The part of a tick in which it gets to a prayer it clicks as the next one shows. */
const WAIT_SHARE = 0.95;
/** From seeing which prayer is wanted to moving for it. */
const REACTION_MS = 200;
/** Kept on a click before leaving to wait on the next, so it is seen to land. */
const HOLD_MS = 100;
/** A side-panel tab just opened shows its controls within this, or not at all: both, as a busy tick has few frames. */
const PANEL_WAIT_MS = 150;
const PANEL_WAIT_FRAMES = 5;
/** A hand swings to the side over a long move, by up to this share of it, and goes straight over a short one. */
const SWING_SHARE = 0.14;
const SWING_FROM_PX = 60;
const SWING_MAX_PX = 45;

/**
 * An auto mode's mouse: goes straight to what it clicks next and waits there, so a click it saw coming lands
 * as its tick shows. The rest of the tick's clicks follow in order, the quicker the more there are, with the
 * side panel's tabs changed by their F-keys on the way. Unlike training's pointer it knows no script: a changed
 * plan turns it from wherever it has got to.
 */
export class GhostMouseMotion {
  private plan: GhostMousePlan | null = null;
  private queue: PointerTarget[] = [];
  private clicksEndAt = 0;
  /** By when it is on a prayer it clicks next. */
  private waitFrom = 0;
  private leg: Leg | null = null;
  private legs = 0;
  private position: Point | null = null;
  private lastPressAt = Number.NEGATIVE_INFINITY;
  /** The plan whose next click has had its tab opened, to wait there. */
  private tabReadied: GhostMousePlan | null = null;
  /** When the tab for the click in hand was opened, and the frames since. */
  private tabOpened: { readonly at: number; frames: number } | null = null;

  frame(
    plan: GhostMousePlan,
    now: number,
    sources: GhostMouseSources,
  ): { position: Point | null; presses: GhostMousePress[] } {
    const { resolve, openPanel, tickMs } = sources;
    if (plan !== this.plan) {
      this.plan = plan;
      // After any a slow tick left unshown.
      this.queue.push(...plan.clicks);
      this.clicksEndAt = now + tickMs * CLICKS_SHARE;
      this.waitFrom = now + tickMs * WAIT_SHARE;
    }
    if (this.tabOpened) this.tabOpened.frames++;
    const presses: GhostMousePress[] = [];
    while (true) {
      const click: PointerTarget | undefined = this.queue[0];
      const goal = click ?? plan.next;
      if (!goal) break;
      const point = resolve(goal);
      if (!point) {
        const panel = panelOf(goal);
        if (!click) {
          if (panel && this.tabReadied !== plan) {
            openPanel(panel);
            this.tabReadied = plan;
          }
          break;
        }
        const opened = this.tabOpened;
        if (opened && (now - opened.at < PANEL_WAIT_MS || opened.frames < PANEL_WAIT_FRAMES)) break;
        if (panel && !opened) {
          openPanel(panel);
          this.tabOpened = { at: now, frames: 0 };
          break;
        }
        // Nowhere on screen to show it.
        this.finishClick();
        continue;
      }
      if (!this.follow(goal, point, now, sources)) break;
      if (!click) break;

      presses.push({ target: goal, ...(this.position ?? point) });
      this.lastPressAt = now;
      this.finishClick();
    }
    return { position: this.position, presses };
  }

  private finishClick(): void {
    this.queue.shift();
    this.tabOpened = null;
  }

  /** Moves toward `target`, which is at `point` now, and says whether it is there. */
  private follow(target: PointerTarget, middle: Point, now: number, { spread }: GhostMouseSources): boolean {
    if (!this.leg || !isSame(this.leg.target, target)) {
      this.legs++;
      const radius = (spread?.(target) ?? 0) * Math.sqrt(vary(this.legs, 1));
      const angle = vary(this.legs, 2) * 2 * Math.PI;
      const aim = { x: radius * Math.cos(angle), y: radius * Math.sin(angle) };
      const point = { x: middle.x + aim.x, y: middle.y + aim.y };
      const from = this.position ?? point;
      const isClick = this.queue.length > 0;
      const isPrayer = target.kind === 'prayer';
      const start = isClick ? now : Math.max(now + (isPrayer ? REACTION_MS : 0), this.lastPressAt + HOLD_MS);
      let room = Number.POSITIVE_INFINITY;
      if (isClick) room = Math.max(0, this.clicksEndAt - now) / this.queue.length;
      // Clicked as the next tick shows, and lit as it is clicked: the mouse is to be there by then.
      else if (isPrayer) room = Math.max(0, this.waitFrom - start);
      const distance = Math.hypot(point.x - from.x, point.y - from.y);
      this.leg = {
        target,
        from,
        start,
        duration: distance === 0 ? 0 : Math.min(room, travelTicks(distance) * OSRS_TICK_MS),
        aim,
        swing:
          Math.min(SWING_MAX_PX, Math.max(0, distance - SWING_FROM_PX) * SWING_SHARE) * (2 * vary(this.legs, 3) - 1),
      };
    }
    const { from, start, duration, aim, swing } = this.leg;
    const point = { x: middle.x + aim.x, y: middle.y + aim.y };
    const elapsed = now - start;
    const progress = elapsed >= duration ? 1 : Math.max(0, elapsed / duration);
    // Off quickly and slowing onto the target, as a hand does: halfway there at about 0.4 of the time.
    const pace = progress ** 0.75;
    const eased = pace ** 3 * (10 - 15 * pace + 6 * pace * pace);
    const [dx, dy] = [point.x - from.x, point.y - from.y];
    const side = (swing * Math.sin(Math.PI * eased)) / (Math.hypot(dx, dy) || 1);
    this.position = progress === 1 ? point : { x: from.x + dx * eased - dy * side, y: from.y + dy * eased + dx * side };
    return progress === 1;
  }
}

/** A number from 0 to 1 that differs from one move to the next, and is the same each time it is played. */
function vary(leg: number, salt: number): number {
  const wave = Math.sin(leg * 127.1 + salt * 311.7) * 43758.5453;
  return wave - Math.floor(wave);
}

function isSame(a: PointerTarget, b: PointerTarget): boolean {
  return a === b || JSON.stringify(a) === JSON.stringify(b);
}
