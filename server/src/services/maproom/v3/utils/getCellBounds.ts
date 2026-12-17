export type Coord = Readonly<{ x: number; y: number }>;

interface Bounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

/**
 * Computes the bounding box for an array of coordinates.
 * Used to create efficient range queries for database lookups.
 *
 * @param {Coord[]} coords - Array of coordinate objects with x and y properties.
 * @returns {Bounds} - The min/max X and Y values forming the bounding box.
 */
export const getCellBounds = (coords: Coord[]): Bounds => {
  let minX = Infinity, maxX = -Infinity;
  let minY = Infinity, maxY = -Infinity;

  for (const { x, y } of coords) {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }

  return { minX, maxX, minY, maxY };
}


/**
 * Inferno-only (17 December: the map wraps round): the ranges along one axis (0 .. size-1) that hold these values and
 * `pad` either side, the shortest way round: one range, or two where they sit either side of the map's edge (a view across
 * the side asks for cells near 0 and near the far end). Each range [lo, hi], inside 0 .. size-1.
 */
export const wrappedRanges = (values: number[], size: number, pad: number): [number, number][] => {
  if (!values.length) return [];
  const sorted = [...new Set(values)].sort((a, b) => a - b);
  // the widest gap between values (round the end too): the ranges are everything but it
  let gapAt = sorted.length - 1;
  let gap = sorted[0] + size - sorted[sorted.length - 1];
  for (let i = 0; i < sorted.length - 1; i++) {
    const g = sorted[i + 1] - sorted[i];
    if (g > gap) {
      gap = g;
      gapAt = i;
    }
  }
  const lo = sorted[(gapAt + 1) % sorted.length] - pad;
  const hi = sorted[gapAt] + pad;
  if (gap <= 2 * pad + 1) return [[0, size - 1]];
  // lo .. hi going round: split where it crosses the edge
  const span = (((hi - lo) % size) + size) % size;
  const a = ((lo % size) + size) % size;
  if (a + span < size) return [[a, a + span]];
  return [[a, size - 1], [0, (a + span) % size]];
};
