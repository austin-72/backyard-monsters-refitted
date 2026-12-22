import { EnumYardType } from "../../../enums/EnumYardType.js";
import { getHexNeighborOffsets, wrapX, wrapY } from "./getHexNeighborOffsets.js";

type Coord = [number, number];

const coordsCache = new Map<number, Coord[]>();

export const isDefensiveStructure = (type?: number): boolean =>
  type === EnumYardType.STRONGHOLD ||
  type === EnumYardType.RESOURCE ||
  type === EnumYardType.PLAYER;

/**
 * Inferno-only (17 December, the user's "make it so that there are only ever 3 around the building"): the defenders
 * stand at every other neighbour, east, north-west and south-west (indices into getHexNeighborOffsets), a triangle.
 * The other three neighbours stay clear (getRingCoords: the map keeps them empty, generateCells).
 */
const DEFENDER_SLOTS = [0, 3, 5];

/** All six neighbours of a cell (wrapping round the map), defenders or not. */
export const getRingCoords = (x: number, y: number): Coord[] => getHexNeighborOffsets(y).map(([dx, dy]): Coord => [wrapX(x + dx), wrapY(y + dy)]);

/**
 * Returns the surrounding defender coordinates for a cell (three: DEFENDER_SLOTS).
 *
 * @param {number} x - Cell x coordinate
 * @param {number} y - Cell y coordinate
 * @param {EnumYardType} cellType - Cell type. Defaults to PLAYER to return all neighbors when not specified.
 * @returns Array of [x, y] coordinate tuples for defender positions
 */
export const getDefenderCoords = (x: number, y: number, cellType = EnumYardType.PLAYER): Coord[] => {
  if (!isDefensiveStructure(cellType)) return [];

  // (22 December: a number, not a text made for every cell of every getcells)
  const cacheKey = x * 65536 + y;
  const cached = coordsCache.get(cacheKey);
  if (cached) return cached;

  const offsets = getHexNeighborOffsets(y);
  // (Inferno-only, 17 December: the map wraps round: a place at an edge has its neighbours across it)
  const coords: Coord[] = DEFENDER_SLOTS.map((i): Coord => [wrapX(x + offsets[i][0]), wrapY(y + offsets[i][1])]);

  coordsCache.set(cacheKey, coords);
  return coords;
};
