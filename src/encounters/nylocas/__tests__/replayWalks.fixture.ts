import type { NylocasLane } from '../../../npcs/nylocas/constants';
import type { Coordinate } from '../../../types/simulation';

/**
 * Where wave Nylocas stood in recorded rooms, read by eye off Blert's public replay page (blert.io/raids/tob/<id>/nylocas).
 * Ages count from the spawn tick; tiles are local, a big's its south-west one. Rooms, by the start of their id:
 * bfeab6b7 and ee289ce0 (trio), bf750746, 68136ff4 and 18f86e73 (solo).
 */
export const REPLAY_WALKS: readonly {
  readonly room: string;
  readonly wave: number;
  readonly lane: NylocasLane;
  readonly slot: 0 | 1;
  readonly at: Readonly<Record<number, Coordinate>>;
}[] = [
  { room: 'bf750746', wave: 1, lane: 'east', slot: 0, at: { 12: [34, 28] } },
  { room: 'bf750746', wave: 1, lane: 'south', slot: 0, at: { 12: [34, 21] } },
  { room: '68136ff4', wave: 4, lane: 'east', slot: 0, at: { 12: [37, 27] } },
  { room: '68136ff4', wave: 4, lane: 'south', slot: 0, at: { 12: [29, 19] } },
  { room: '68136ff4', wave: 4, lane: 'west', slot: 0, at: { 12: [26, 28] } },
  { room: 'bf750746', wave: 5, lane: 'west', slot: 0, at: { 8: [25, 24], 12: [26, 21] } },
  { room: '68136ff4', wave: 6, lane: 'south', slot: 0, at: { 11: [30, 20] } },
  { room: '68136ff4', wave: 6, lane: 'west', slot: 0, at: { 11: [28, 27] } },
  { room: 'bf750746', wave: 7, lane: 'east', slot: 0, at: { 12: [34, 28] } },
  { room: 'bf750746', wave: 7, lane: 'south', slot: 0, at: { 12: [34, 21] } },
  { room: 'bf750746', wave: 8, lane: 'east', slot: 0, at: { 12: [37, 21] } },
  { room: 'bf750746', wave: 8, lane: 'south', slot: 0, at: { 12: [29, 21] } },
  { room: 'bf750746', wave: 9, lane: 'east', slot: 0, at: { 12: [34, 28] } },
  { room: 'bf750746', wave: 9, lane: 'west', slot: 0, at: { 12: [29, 27] } },
  { room: 'bf750746', wave: 10, lane: 'east', slot: 1, at: { 9: [36, 25] } },
  { room: 'bf750746', wave: 10, lane: 'west', slot: 1, at: { 9: [26, 25], 10: [26, 26], 11: [26, 27] } },
  { room: '18f86e73', wave: 11, lane: 'east', slot: 1, at: { 10: [37, 25], 11: [37, 26], 12: [37, 27], 14: [37, 28] } },
  { room: '18f86e73', wave: 11, lane: 'south', slot: 0, at: { 10: [32, 19], 11: [33, 19], 12: [34, 19] } },
  { room: '18f86e73', wave: 11, lane: 'south', slot: 1, at: { 10: [31, 19], 11: [30, 19], 12: [29, 19] } },
  { room: 'bf750746', wave: 13, lane: 'west', slot: 1, at: { 11: [26, 27] } },
  { room: 'bf750746', wave: 14, lane: 'south', slot: 0, at: { 11: [33, 19] } },
  { room: 'bf750746', wave: 14, lane: 'south', slot: 1, at: { 11: [30, 19] } },
  { room: 'bf750746', wave: 15, lane: 'east', slot: 1, at: { 11: [37, 26] } },
  { room: 'bf750746', wave: 15, lane: 'south', slot: 0, at: { 11: [30, 19] } },
  { room: 'bf750746', wave: 17, lane: 'east', slot: 0, at: { 11: [36, 27] } },
  { room: 'bf750746', wave: 17, lane: 'south', slot: 0, at: { 11: [32, 19] } },
  { room: 'bf750746', wave: 17, lane: 'west', slot: 0, at: { 11: [26, 22] } },
  { room: 'bf750746', wave: 21, lane: 'east', slot: 0, at: { 9: [37, 25], 10: [37, 26], 11: [37, 27] } },
  { room: 'bf750746', wave: 21, lane: 'south', slot: 0, at: { 11: [33, 19] } },
  { room: 'bf750746', wave: 21, lane: 'west', slot: 1, at: { 9: [26, 25], 10: [26, 26] } },
  { room: 'bfeab6b7', wave: 22, lane: 'south', slot: 0, at: { 12: [34, 19] } },
  { room: 'bfeab6b7', wave: 22, lane: 'south', slot: 1, at: { 12: [29, 19] } },
  { room: 'bf750746', wave: 25, lane: 'south', slot: 0, at: { 11: [30, 19] } },
  { room: 'bf750746', wave: 26, lane: 'south', slot: 0, at: { 11: [30, 19] } },
  { room: 'bf750746', wave: 28, lane: 'south', slot: 0, at: { 11: [33, 19] } },
  { room: 'bf750746', wave: 28, lane: 'south', slot: 1, at: { 11: [30, 19] } },
  { room: '18f86e73', wave: 31, lane: 'east', slot: 1, at: { 11: [37, 22] } },
  { room: '68136ff4', wave: 31, lane: 'west', slot: 1, at: { 9: [26, 25], 10: [26, 26], 11: [26, 27], 12: [26, 28] } },
];
