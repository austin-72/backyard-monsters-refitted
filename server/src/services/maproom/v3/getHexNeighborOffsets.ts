import { MapRoom3 } from "../../../enums/MapRoom.js";

// ODD-R (odd-row) horizontal hexagon offsets - matches client logic in MapRoom3CellGraphic.ts lines 562-603
// For EVEN rows (y % 2 == 0): left-aligned
const HEX_OFFSETS_EVEN_ROW = [
  [+1,  0],  // E
  [-1,  0],  // W
  [ 0, -1],  // NE
  [-1, -1],  // NW
  [ 0, +1],  // SE
  [-1, +1],  // SW
] as const;

// For ODD rows (y % 2 == 1): right-aligned (shifted right)
const HEX_OFFSETS_ODD_ROW = [
  [+1,  0],  // E
  [-1,  0],  // W
  [+1, -1],  // NE
  [ 0, -1],  // NW
  [+1, +1],  // SE
  [ 0, +1],  // SW
] as const;

/**
 * Returns hex neighbor offsets based on row parity.
 * Only Y coordinate matters for determining offset set (odd-row layout).
 *
 * @param y - Row coordinate to determine offset set
 * @returns Array of [dx, dy] offset tuples for the 6 hex neighbors
 */
export const getHexNeighborOffsets = (y: number) => Math.abs(y % 2) === 1 ? HEX_OFFSETS_ODD_ROW : HEX_OFFSETS_EVEN_ROW;

/**
 * Converts odd-r offset coordinates to cube coordinates.
 */
const offsetToCube = (x: number, y: number) => {
  const col = x - (y - (y & 1)) / 2;
  return [col, y, -col - y] as const;
};

/** The hex distance on a flat grid (no wrapping). */
export const getHexDistanceFlat = (x1: number, y1: number, x2: number, y2: number): number => {
  const [q1, r1, s1] = offsetToCube(x1, y1);
  const [q2, r2, s2] = offsetToCube(x2, y2);
  return Math.max(Math.abs(q1 - q2), Math.abs(r1 - r2), Math.abs(s1 - s2));
};

/** Inferno-only (17 December, the user's "make the side wrap"): x on Map Room 3's map, wrapped round (0 .. WIDTH-1). */
export const wrapX = (x: number): number => ((x % MapRoom3.WIDTH) + MapRoom3.WIDTH) % MapRoom3.WIDTH;

/** y wrapped round (0 .. HEIGHT-1; HEIGHT is even, so a row's odd or even stays so across the wrap). */
export const wrapY = (y: number): number => ((y % MapRoom3.HEIGHT) + MapRoom3.HEIGHT) % MapRoom3.HEIGHT;

/**
 * The hex distance between two cells of Map Room 3. Inferno-only (17 December, the user's: "make the side wrap ... We will
 * also need to calculate closest distance wrapped around each side (or two sides)"): the map's sides meet (left and
 * right, top and bottom), so it is the shortest of the ways round: straight, across one side, or across two (a corner),
 * the target taken a whole map's width and/or height over. With HEIGHT even the rows' shifts line up across the wrap.
 */
export const getHexDistance = (x1: number, y1: number, x2: number, y2: number): number => {
  const W = MapRoom3.WIDTH;
  const H = MapRoom3.HEIGHT;
  const ax = wrapX(x1), ay = wrapY(y1), bx = wrapX(x2), by = wrapY(y2);
  let best = Infinity;
  for (const sy of [-H, 0, H]) {
    for (const sx of [-W, 0, W]) {
      best = Math.min(best, getHexDistanceFlat(ax, ay, bx + sx, by + sy));
    }
  }
  return best;
};
