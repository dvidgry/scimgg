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
  readonly openPanel: (panel: PointerPanel) => void;
  readonly tickMs: number;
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
}

/** The part of a tick its clicks are made in, however many there are. */
const CLICKS_SHARE = 0.8;
/** Kept on a click before leaving to wait on the next, so it is seen to land. */
const HOLD_MS = 100;
/** A side-panel tab just opened shows its controls within this, or not at all: both, as a busy tick has few frames. */
const PANEL_WAIT_MS = 150;
const PANEL_WAIT_FRAMES = 5;

/**
 * An auto mode's mouse: goes straight to what it clicks next and waits there, so a click it saw coming lands
 * as its tick shows. The rest of the tick's clicks follow in order, the quicker the more there are. Unlike
 * training's pointer it knows no script: a changed plan turns it from wherever it has got to.
 */
export class GhostMouseMotion {
  private plan: GhostMousePlan | null = null;
  private queue: PointerTarget[] = [];
  private clicksEndAt = 0;
  private leg: Leg | null = null;
  private position: Point | null = null;
  private lastPressAt = Number.NEGATIVE_INFINITY;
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
    }
    if (this.tabOpened) this.tabOpened.frames++;
    const presses: GhostMousePress[] = [];
    while (true) {
      const click: PointerTarget | undefined = this.queue[0];
      const goal = click ?? plan.next;
      if (!goal) break;
      let target = goal;
      let point = resolve(goal);
      if (!point) {
        if (!click) break;
        const panel = panelOf(click);
        const opened = this.tabOpened;
        if (opened && (now - opened.at < PANEL_WAIT_MS || opened.frames < PANEL_WAIT_FRAMES)) break;
        if (panel && !opened) {
          target = { kind: 'panel-tab', panel };
          point = resolve(target);
        }
        if (!point) {
          // Nowhere on screen to show it.
          this.finishClick();
          continue;
        }
      }
      if (!this.follow(target, point, now, target !== goal)) break;
      if (!click) break;

      presses.push({ target, ...point });
      this.lastPressAt = now;
      if (target.kind === 'panel-tab') {
        openPanel(target.panel);
        if (target !== goal) {
          this.tabOpened = { at: now, frames: 0 };
          break;
        }
      }
      this.finishClick();
    }
    return { position: this.position, presses };
  }

  private finishClick(): void {
    this.queue.shift();
    this.tabOpened = null;
  }

  /** Moves toward `target`, which is at `point` now, and says whether it is there. */
  private follow(target: PointerTarget, point: Point, now: number, isTabFirst: boolean): boolean {
    if (!this.leg || !isSame(this.leg.target, target)) {
      const from = this.position ?? point;
      const isClick = this.queue.length > 0;
      const room = isClick
        ? Math.max(0, this.clicksEndAt - now) / (this.queue.length + (isTabFirst ? 1 : 0))
        : Number.POSITIVE_INFINITY;
      const distance = Math.hypot(point.x - from.x, point.y - from.y);
      this.leg = {
        target,
        from,
        start: isClick ? now : Math.max(now, this.lastPressAt + HOLD_MS),
        duration: distance === 0 ? 0 : Math.min(room, travelTicks(distance) * OSRS_TICK_MS),
      };
    }
    const { from, start, duration } = this.leg;
    const elapsed = now - start;
    const progress = elapsed >= duration ? 1 : Math.max(0, elapsed / duration);
    const eased = progress * progress * (3 - 2 * progress);
    this.position = { x: from.x + (point.x - from.x) * eased, y: from.y + (point.y - from.y) * eased };
    return progress === 1;
  }
}

function isSame(a: PointerTarget, b: PointerTarget): boolean {
  return a === b || JSON.stringify(a) === JSON.stringify(b);
}
