import type { Coordinate } from '../../types/simulation';

export { NYLOCAS_KIND } from '../catalog';
export const NYLOCAS_MAP_SQUARE = { x: 51, y: 66 } as const;
export const NYLOCAS_PLAYER_START: Coordinate = [32, 25];

/** The floor: 12 by 12, less a 2 by 2 notch in each corner where the pillars stand. */
export const NYLOCAS_ROOM = { minX: 26, maxX: 37, minY: 19, maxY: 30 } as const;

export function isRoomFloor([x, y]: Readonly<Coordinate>): boolean {
  const { minX, maxX, minY, maxY } = NYLOCAS_ROOM;
  if (x < minX || x > maxX || y < minY || y > maxY) return false;
  const nearSide = x < minX + 2 || x > maxX - 2;
  const nearEnd = y < minY + 2 || y > maxY - 2;
  return !(nearSide && nearEnd);
}

export const ROOM_FLOOR: readonly Coordinate[] = Array.from(
  { length: 144 },
  (_, index): Coordinate => [NYLOCAS_ROOM.minX + (index % 12), NYLOCAS_ROOM.minY + Math.floor(index / 12)],
).filter(isRoomFloor);

/** Ticks from the last Nylocas leaving to victory. The boss is not part of this room. */
export const NYLOCAS_VICTORY_DELAY_TICKS = 3;
