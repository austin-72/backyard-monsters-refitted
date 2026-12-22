import alea from "alea";

import { createNoise4D } from "simplex-noise";
import { MapRoom3 } from "../../../enums/MapRoom.js";
import { EnumYardType } from "../../../enums/EnumYardType.js";
import { getDefenderCoords, getRingCoords } from "./getDefenderCoords.js";
import { getDefenderLevels } from "./getDefenderLevels.js";
import { calculateStructureLevel } from "./calculateStructureLevel.js";
import { isValidPosition } from "./utils/isValidPosition.js";
import { getHexNeighborOffsets, wrapX, wrapY } from "./getHexNeighborOffsets.js";
import { infernoOnlyConfig } from "../../../config/InfernoOnlyConfig.js";

import {
  CELL_SEED,
  PLACEMENT_NOISE_SCALE,
  PLACEMENT_THRESHOLD,
  MAX_CELL_ALTITUDE,
  MIN_CELL_ALTITUDE,
  STRONGHOLD_SEED,
  STRONGHOLD_GRID_SIZE,
  STRONGHOLD_JITTER,
  RESOURCE_SEED,
  TRIBE_OUTPOST_SEED,
  STRUCTURE_LEVELS,
} from "../../../config/MapRoom3Config.js";

export interface GeneratedCell {
  x: number;
  y: number;
  altitude?: number;
  type?: number;
  level?: number;
  /** Inferno-only: a lava lake's cell (its seed, or a cell under its picture): blocked, no home goes here */
  lake?: boolean;
  /** Inferno-only (17 December): a large lava pool's cell (lake too: nothing stands there), drawn by its pool */
  pool?: boolean;
  /** Inferno-only (17 December): a wall cell, the rock spires */
  wall?: boolean;
  /** A defender's: the cellKey of the stronghold or resource place it guards (17 December: Moloch's are Moloch's) */
  of?: number;
}

/**
 * Inferno-only (16 December, the critics' and the user's "some lava pits might be cool"): Map Room 3's lava lakes. The
 * seed cell (altitude LAKE_ALT + shape*2 + variant, 81-88) draws the lake's picture centred on itself; the other cells
 * under the picture get LAKE_FILL_ALT (89): blocked, drawing nothing. A lake goes only where every cell under its
 * picture, and a margin round it, is free, so it never covers a place.
 */
export const LAKE_ALT = 81;
export const LAKE_FILL_ALT = 89;
/** each shape's picture (px at zoom 1, the cell pitch is 104 x 50) */
const LAKE_SHAPES = [
  { w: 150, h: 92 }, // a pool
  { w: 280, h: 150 }, // a lake
  { w: 430, h: 130 }, // a long lake
  { w: 420, h: 230 }, // a big lake
];
/** seed cell key -> the keys of the cells under its picture (getCells drops a lake a player's home now stands in) */
export const lakeFootprints = new Map<number, number[]>();
const cellPx = (x: number, y: number) => ({ px: x * 104 + (y & 1 ? 52 : 0), py: y * 50 });

let cachedCells: Map<number, GeneratedCell> | null = null;

/** Packs x,y coordinates into a single numeric key for Map lookups. */
export const cellKey = (x: number, y: number): number => (x << 16) | y;


// ============================================================================
// Inferno-only (17 December, the user's: "make larger pools of lava and reuse what are currently the edges of the map in
// parts of the map. There should be some small section of map that are basically nothing as they use the wall things or
// they are large lava pools. If currently the map is 80% interactable things, make it closer to 60% after the change.
// The large clusters of lava and walls should feel natural.") The map is a torus now (it wraps round both ways), and
// about a quarter of it is dead ground: large lava pools (drawn by the game as one smooth pool each over its cells:
// the game's IoMr3Lava, from the minimap's cells) and ridges of the rock spires that were the map's edge (WALL_ALT). Every noise is the torus's own
// (torusNoise), so nothing has a seam where the sides meet.
// ============================================================================

/** A large lava pool's cells: drawn as nothing (the pool's own picture, the game's IoMr3Lava, covers them). */
export const POOL_ALT = 90;
/** A wall cell: the rock spires the map's edge was drawn with (the tile set's 99-100 range: 100, the edge's own height). */
export const WALL_ALT = 100;

/** The share of the map's cells in large lava pools, and in spire walls (the small lakes come on top, about 2%). */
const LAVA_SHARE = 0.125;
const WALL_SHARE = 0.1;

/** A cell's middle in the map's pixels (zoom 1: 104 a column, 50 a row, odd rows half a cell right). */
const cellMid = (x: number, y: number) => ({ px: x * 104 + (y & 1 ? 52 : 0) + 52, py: y * 50 + 34 });

/** Noise over the torus: the map's pixels round both ways (4D simplex on two circles), features about `scale` px. */
export const torusNoise = (seed: string, scale: number) => {
  const n4 = createNoise4D(alea(seed));
  const PW = MapRoom3.WIDTH * 104;
  const PH = MapRoom3.HEIGHT * 50;
  const r1 = PW / (2 * Math.PI) / scale;
  const r2 = PH / (2 * Math.PI) / scale;
  return (px: number, py: number): number => {
    const a = (2 * Math.PI * px) / PW;
    const b = (2 * Math.PI * py) / PH;
    return n4(r1 * Math.cos(a), r1 * Math.sin(a), r2 * Math.cos(b), r2 * Math.sin(b));
  };
};

/** As torusNoise, its features `sx` px across and `sy` px down (a stretched noise, still seamless round the torus). */
const torusNoiseXY = (seed: string, sx: number, sy: number) => {
  const n4 = createNoise4D(alea(seed));
  const PW = MapRoom3.WIDTH * 104;
  const PH = MapRoom3.HEIGHT * 50;
  const r1 = PW / (2 * Math.PI) / sx;
  const r2 = PH / (2 * Math.PI) / sy;
  return (px: number, py: number): number => {
    const a = (2 * Math.PI * px) / PW;
    const b = (2 * Math.PI * py) / PH;
    return n4(r1 * Math.cos(a), r1 * Math.sin(a), r2 * Math.cos(b), r2 * Math.sin(b));
  };
};

const neighbours = (x: number, y: number): [number, number][] =>
  getHexNeighborOffsets(y).map(([dx, dy]) => [wrapX(x + dx), wrapY(y + dy)]);

/** The cells of `cells` in groups that touch (round the wrap too). */
const components = function* (cells: Set<number>): Generator<void, number[][]> {
  const seen = new Set<number>();
  const out: number[][] = [];
  let worked = 0;
  for (const start of cells) {
    if (seen.has(start)) continue;
    const group: number[] = [];
    const stack = [start];
    seen.add(start);
    while (stack.length) {
      const k = stack.pop()!;
      group.push(k);
      if (++worked % 4000 === 0) yield;
      for (const [nx, ny] of neighbours(k >> 16, k & 0xffff)) {
        const nk = cellKey(nx, ny);
        if (cells.has(nk) && !seen.has(nk)) {
          seen.add(nk);
          stack.push(nk);
        }
      }
    }
    out.push(group);
  }
  return out;
};

/** The value at which `share` of the values are above. */
const quantile = (values: Float64Array, share: number): number => {
  const sorted = Float64Array.from(values).sort();
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor(sorted.length * (1 - share))))];
};

/** Where the dead ground is: the lava pools' cells (by pool) and the walls'. */
const deadGround = function* (): Generator<void, { lava: Set<number>; wall: Set<number> }> {
  const W = MapRoom3.WIDTH;
  const H = MapRoom3.HEIGHT;
  const N = W * H;
  // the pools (17 December, admintester's #150: "everything large structure wise (lava pools) seems to be elongated
  // vertically, they should come in all shapes and sizes, horizontally elongated, L shapes, islands, etc"): three
  // noises, one stretched across, one down, one round, each taking over in its own parts of the map (a broad
  // selector), the whole bent by a broad warp (so pools bend into L's and hooks), less a fine noise where it is high
  // (islands). Sizes in the map's pixels, a cell 104 across and a row 50 down: the far map (one square a cell) shows a
  // row as tall as a cell is wide, so "across" is wide there too
  const acrossN = torusNoiseXY(CELL_SEED + "-pools-across", 3800, 1100);
  const downN = torusNoiseXY(CELL_SEED + "-pools-down", 1900, 1900);
  const roundN = torusNoiseXY(CELL_SEED + "-pools-round", 2800, 1500);
  const fineN = torusNoiseXY(CELL_SEED + "-pools-fine", 900, 480);
  const selA = torusNoise(CELL_SEED + "-pools-selA", 5200);
  const selB = torusNoise(CELL_SEED + "-pools-selB", 5200);
  const warpX = torusNoise(CELL_SEED + "-pools-warpx", 4400);
  const warpY = torusNoise(CELL_SEED + "-pools-warpy", 4400);
  const islandN = torusNoiseXY(CELL_SEED + "-pools-islands", 420, 260);
  const lavaN = (px: number, py: number): number => {
    const wx = px + warpX(px, py) * 1800;
    const wy = py + warpY(px, py) * 900;
    // (weights by the selectors: soft, so the kinds blend where their parts meet)
    const a = Math.exp(selA(px, py) * 2.2);
    const b = Math.exp(selB(px, py) * 2.2);
    const c = Math.exp(0.35);
    const v = (acrossN(wx, wy) * a + downN(wx, wy) * b + roundN(wx, wy) * c) / (a + b + c);
    return v * 0.86 + fineN(wx, wy) * 0.14 - 0.22 * Math.max(0, islandN(px, py) - 0.5);
  };
  // the walls: ridges (where a noise crosses nought), only in some parts of the map (a broad mask)
  // (17 December, admintester's #150: not all running down the map either: stretched across a little, as the pools)
  const ridgeA = torusNoiseXY(CELL_SEED + "-ridges-a", 3000, 1500);
  const ridgeB = torusNoiseXY(CELL_SEED + "-ridges-b", 1300, 650);
  const ridgeN = (px: number, py: number) => ridgeA(px, py) * 0.72 + ridgeB(px, py) * 0.28;
  const maskN = torusNoise(CELL_SEED + "-ridgemask", 4200);
  const lavaV = new Float64Array(N);
  const wallV = new Float64Array(N);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const { px, py } = cellMid(x, y);
      lavaV[y * W + x] = lavaN(px, py);
      const ridge = Math.pow(1 - Math.min(1, Math.abs(ridgeN(px, py)) * 2.5), 3);
      const mask = Math.min(1, Math.max(0, (maskN(px, py) + 0.15) * 1.6));
      wallV[y * W + x] = ridge * mask;
    }
    if (y % 4 === 3) yield;
  }
  yield;
  const lavaT = quantile(lavaV, LAVA_SHARE * 1.08);
  yield;
  let lava = new Set<number>();
  for (let i = 0; i < N; i++) if (lavaV[i] > lavaT) lava.add(cellKey(i % W, Math.floor(i / W)));
  // (no specks: a pool under 30 cells is dry ground; a dry hole of under 10 cells in a pool is lava)
  yield;
  const keep = new Set<number>();
  for (const g of yield* components(lava)) if (g.length >= 30) for (const k of g) keep.add(k);
  lava = keep;
  yield;
  const dry = new Set<number>();
  for (let i = 0; i < N; i++) {
    const k = cellKey(i % W, Math.floor(i / W));
    if (!lava.has(k)) dry.add(k);
    if (i % 20_000 === 19_999) yield;
  }
  for (const g of yield* components(dry)) if (g.length < 10) for (const k of g) lava.add(k);
  // the walls: the highest ridges off the lava (and a cell clear of it, so a pool's shore isn't spires all round)
  yield;
  const nearLava = new Set<number>();
  for (const k of lava) for (const [nx, ny] of neighbours(k >> 16, k & 0xffff)) nearLava.add(cellKey(nx, ny));
  yield;
  const free = new Float64Array(N).fill(-9);
  for (let i = 0; i < N; i++) {
    const k = cellKey(i % W, Math.floor(i / W));
    if (!lava.has(k) && !nearLava.has(k)) free[i] = wallV[i];
    if (i % 20_000 === 19_999) yield;
  }
  const wallT = quantile(free, WALL_SHARE * 1.1);
  yield;
  let wall = new Set<number>();
  for (let i = 0; i < N; i++) if (free[i] > wallT && free[i] > -9) wall.add(cellKey(i % W, Math.floor(i / W)));
  // (no lone spires: a wall of under 6 cells is ground)
  const keepW = new Set<number>();
  for (const g of yield* components(wall)) if (g.length >= 6) for (const k of g) keepW.add(k);
  wall = keepW;
  return { lava, wall };
};

/**
 * Generates all procedural cells for Map Room 3 and returns them as a Map. Results are cached at module level - only
 * generated once per server lifetime.
 *
 * Cells include: the dead ground (large lava pools, spire walls), strongholds, resources, tribe outposts, defenders, the
 * small lava lakes, and terrain (the ground's patches). Inferno-only (17 December): the map wraps round, so there is no
 * edge, every placement checks its neighbours across the sides, and the noises are the torus's own.
 */
export const getGeneratedCells = (): Map<number, GeneratedCell> => {
  if (cachedCells) return cachedCells;
  // (begun by prepareGeneratedCells and not done yet: gone on with from where it is, here and now)
  making ??= generate();
  let step = making.next();
  while (!step.done) step = making.next();
  making = null;
  cachedCells = step.value;
  return cachedCells;
};

/** (22 December) The map being made: a step at a time (generate), always the same one whoever takes the steps. */
let making: Generator<void, Map<number, GeneratedCell>> | null = null;

/**
 * (22 December) The map made after the server's start, in the background: at once it held up every player for about a
 * second, 3 seconds after each restart. Other requests go in between its steps; one that needs the map takes the rest of
 * the steps itself (getGeneratedCells).
 */
export const prepareGeneratedCells = async (): Promise<void> => {
  while (!cachedCells) {
    making ??= generate();
    const step = making.next();
    if (step.done) {
      cachedCells = step.value;
      making = null;
      return;
    }
    await new Promise((resolve) => setImmediate(resolve));
  }
};

/** The map's cells, worked out in steps (each yield: one); nothing in it depends on when they are taken. */
const generate = function* (): Generator<void, Map<number, GeneratedCell>> {

  const cells: GeneratedCell[] = [];
  const occupiedCells = new Set<number>();

  const { WIDTH, HEIGHT } = MapRoom3;
  const W = WIDTH;
  const H = HEIGHT;

  // ============================================================================
  // PHASE 0 (Inferno-only): the dead ground, first, so nothing else goes there
  // ============================================================================
  const dead = yield* deadGround();
  for (const k of dead.lava) {
    cells.push({ x: k >> 16, y: k & 0xffff, altitude: POOL_ALT, lake: true, pool: true });
    occupiedCells.add(k);
  }
  for (const k of dead.wall) {
    cells.push({ x: k >> 16, y: k & 0xffff, altitude: WALL_ALT, wall: true });
    occupiedCells.add(k);
  }
  yield;
  // (17 December: three defenders round a place now, but all six neighbours still have to be clear for it, and are kept
  // clear: the places stand where they did, with open ground between their defenders)
  const freeAll = (x: number, y: number, withDefenders: boolean) =>
    !occupiedCells.has(cellKey(x, y)) && (!withDefenders || getRingCoords(x, y).every(([dx, dy]) => !occupiedCells.has(cellKey(dx, dy))));
  const keepRingClear = (x: number, y: number) => {
    for (const [rx, ry] of getRingCoords(x, y)) occupiedCells.add(cellKey(rx, ry));
  };

  // ============================================================================
  // PHASE 1: Strongholds, one to each square of a grid (about STRONGHOLD_GRID_SIZE), jittered; one off the dead ground
  // or none in that square
  // ============================================================================
  const strongholdRng = alea(STRONGHOLD_SEED);
  const nx = Math.round(W / STRONGHOLD_GRID_SIZE);
  const ny = Math.round(H / STRONGHOLD_GRID_SIZE);

  for (let gy = 0; gy < ny; gy++) {
    if (gy % 4 === 3) yield;
    for (let gx = 0; gx < nx; gx++) {
      const centerX = Math.floor(((gx + 0.5) * W) / nx);
      const centerY = Math.floor(((gy + 0.5) * H) / ny);
      let placed: [number, number] | null = null;
      for (let t = 0; t < 8 && !placed; t++) {
        const jx = Math.floor((strongholdRng() - 0.5) * 2 * STRONGHOLD_JITTER);
        const jy = Math.floor((strongholdRng() - 0.5) * 2 * STRONGHOLD_JITTER);
        const x = wrapX(centerX + jx);
        const y = wrapY(centerY + jy);
        if (freeAll(x, y, true)) placed = [x, y];
      }
      if (!placed) continue;
      const [x, y] = placed;
      const key = cellKey(x, y);
      cells.push({ x, y, type: EnumYardType.STRONGHOLD });
      occupiedCells.add(key);

      const strongholdLevel = calculateStructureLevel(x, y, EnumYardType.STRONGHOLD);
      const defenderLevels = getDefenderLevels(EnumYardType.STRONGHOLD, strongholdLevel);
      const defenders = getDefenderCoords(x, y);
      keepRingClear(x, y);
      if (!defenderLevels) continue;
      for (let i = 0; i < defenders.length; i++) {
        const [fortX, fortY] = defenders[i];
        cells.push({ x: fortX, y: fortY, type: EnumYardType.FORTIFICATION, level: defenderLevels[i], of: key });
        occupiedCells.add(cellKey(fortX, fortY));
      }
    }
  }

  // ============================================================================
  // PHASE 2: Resource Outposts (as many tries to the map's area as before; the dead ground takes its share)
  // ============================================================================
  const resourceRng = alea(RESOURCE_SEED);
  const maxResourceAttempts = W * H * 0.08;

  for (let attempt = 0; attempt < maxResourceAttempts; attempt++) {
    if (attempt % 2000 === 1999) yield;
    const x = Math.floor(resourceRng() * W);
    const y = Math.floor(resourceRng() * H);
    const key = cellKey(x, y);
    if (!freeAll(x, y, true)) continue;

    cells.push({ x, y, type: EnumYardType.RESOURCE });
    occupiedCells.add(key);

    const resourceLevel = calculateStructureLevel(x, y, EnumYardType.RESOURCE);
    const defenderLevels = getDefenderLevels(EnumYardType.RESOURCE, resourceLevel);
    keepRingClear(x, y);
    if (!defenderLevels) continue;
    const defenders = getDefenderCoords(x, y);
    for (let i = 0; i < defenders.length; i++) {
      const [fortX, fortY] = defenders[i];
      cells.push({ x: fortX, y: fortY, type: EnumYardType.FORTIFICATION, level: defenderLevels[i], of: key });
      occupiedCells.add(cellKey(fortX, fortY));
    }
  }

  // ============================================================================
  // PHASE 3: Tribe Outposts
  // ============================================================================
  const tribeRng = alea(TRIBE_OUTPOST_SEED);
  const maxAttempts = W * H * 0.15;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    if (attempt % 4000 === 3999) yield;
    const x = Math.floor(tribeRng() * W);
    const y = Math.floor(tribeRng() * H);
    const key = cellKey(x, y);
    const outpostLevels = STRUCTURE_LEVELS[EnumYardType.OUTPOST];
    const level = outpostLevels[Math.floor(tribeRng() * outpostLevels.length)];
    if (!occupiedCells.has(key)) {
      cells.push({ x, y, type: EnumYardType.OUTPOST, level });
      occupiedCells.add(key);
    }
  }

  // ============================================================================
  // PHASE 3.5 (Inferno-only): the small lava lakes (pictures), about one 10 x 10 block in four, where there's room
  // ============================================================================
  const nearLake = new Set<number>();
  if (infernoOnlyConfig.enabled) {
    const lakeRng = alea(CELL_SEED + "-lakes-v2");
    const BLOCK = 10;
    for (let by = 0; by < H; by += BLOCK) {
      yield;
      for (let bx = 0; bx < W; bx += BLOCK) {
        if (lakeRng() > 0.25) continue;
        const roll = lakeRng();
        let shape = roll < 0.4 ? 0 : roll < 0.75 ? 1 : roll < 0.9 ? 2 : 3;
        const variant = lakeRng() < 0.5 ? 0 : 1;
        let placed = false;
        for (; shape >= 0 && !placed; shape--) {
          const { w, h } = LAKE_SHAPES[shape];
          const rx = Math.ceil(w / 104) + 2;
          const ry = Math.ceil(h / 50) + 2;
          for (let attempt = 0; attempt < 30 && !placed; attempt++) {
            const sx = bx + Math.floor(lakeRng() * BLOCK);
            const sy = by + Math.floor(lakeRng() * BLOCK);
            // (not across the map's sides: its picture is drawn at its seed)
            if (sx - rx < 0 || sy - ry < 0 || sx + rx >= W || sy + ry >= H) continue;
            const c = cellPx(sx, sy);
            const under: number[] = [];
            let clear = true;
            for (let y = sy - ry; y <= sy + ry && clear; y++) {
              for (let x = sx - rx; x <= sx + rx; x++) {
                const p = cellPx(x, y);
                const dx = p.px - c.px;
                const dy = p.py - c.py;
                const near = (dx / (w / 2 + 44)) ** 2 + (dy / (h / 2 + 30)) ** 2 <= 1;
                if (!near) continue;
                const key = cellKey(x, y);
                if (occupiedCells.has(key) || !isValidPosition(x, y)) { clear = false; break; }
                under.push(key);
              }
            }
            if (!clear) continue;
            const seedKey = cellKey(sx, sy);
            if (!under.includes(seedKey)) under.push(seedKey);
            for (const key of under) {
              const x = key >> 16;
              const y = key & 0xffff;
              cells.push({ x, y, altitude: key === seedKey ? LAKE_ALT + shape * 2 + variant : LAKE_FILL_ALT, lake: true });
              occupiedCells.add(key);
            }
            lakeFootprints.set(seedKey, under);
            for (const key of under) for (const [nx2, ny2] of neighbours(key >> 16, key & 0xffff)) nearLake.add(cellKey(nx2, ny2));
            placed = true;
          }
        }
      }
    }
  }

  // ============================================================================
  // PHASE 4: the ground's patches (bushes/clover in the original). Inferno-only: rubble, boulders and obsidian thicker
  // round the spire walls, so the dead ground fades into the land (17 December: the cells round the pools bare, their
  // shore the client's)
  // ============================================================================
  const noise = torusNoise(CELL_SEED, PLACEMENT_NOISE_SCALE * 104);
  const cloverRng = alea(CELL_SEED + "-clover-v2");
  const nearWall = new Set<number>();
  const nearPool = new Set<number>();
  const ring = function* (from: Set<number>, into: Set<number>, steps: number): Generator<void, void> {
    let front = [...from];
    const seen = new Set<number>(from);
    for (let s2 = 0; s2 < steps; s2++) {
      const nextF: number[] = [];
      let n = 0;
      for (const k of front) {
        if (++n % 4000 === 0) yield;
        for (const [nx2, ny2] of neighbours(k >> 16, k & 0xffff)) {
          const nk = cellKey(nx2, ny2);
          if (seen.has(nk)) continue;
          seen.add(nk);
          into.add(nk);
          nextF.push(nk);
        }
      }
      front = nextF;
    }
  };
  yield;
  yield* ring(dead.wall, nearWall, 2);
  yield;
  yield* ring(dead.lava, nearPool, 1);
  yield;

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const key = cellKey(x, y);
      if (occupiedCells.has(key) || nearLake.has(key)) continue;

      let altitude: number | null = null;
      const r = cloverRng();
      if (nearWall.has(key) && r < 0.5) {
        // boulders (60-69) and obsidian (70-79), by the cell
        altitude = 60 + Math.floor(cloverRng() * 20);
      } else if (nearPool.has(key)) {
        // (17 December, the user's "floating" reports and "Bone background should be low depth (near lava)": nothing
        // stands right by a pool; the client lays its low bone shore there)
        continue;
      } else {
        const { px, py } = cellMid(x, y);
        const noiseValue = noise(px, py);
        if (noiseValue > PLACEMENT_THRESHOLD) {
          const normalizedValue = (noiseValue - PLACEMENT_THRESHOLD) / (1 - PLACEMENT_THRESHOLD);
          const lowerRange = 31 - MIN_CELL_ALTITUDE + 1;
          const upperRange = MAX_CELL_ALTITUDE - 50 + 1;
          const scaledValue = normalizedValue * (lowerRange + upperRange);
          altitude = scaledValue < lowerRange ? Math.floor(MIN_CELL_ALTITUDE + scaledValue) : Math.floor(50 + (scaledValue - lowerRange));
        } else if (r > 0.7) {
          altitude = Math.floor(32 + cloverRng() * 17);
        }
      }
      if (altitude !== null) cells.push({ x, y, altitude });
    }
    if (y % 16 === 15) yield;
  }

  // (22 December: put in some thousands at a time, for the same reason)
  const byKey = new Map<number, GeneratedCell>();
  for (let i = 0; i < cells.length; i++) {
    byKey.set(cellKey(cells[i].x, cells[i].y), cells[i]);
    if (i % 10_000 === 9_999) yield;
  }
  return byKey;
};

/** Inferno-only: a cell nothing can stand on (a lake's, a pool's, a wall's). */
export const isDeadCell = (c: GeneratedCell | undefined): boolean => !!c && (!!c.lake || !!c.wall);
