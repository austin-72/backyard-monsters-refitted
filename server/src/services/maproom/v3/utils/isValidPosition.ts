import { MapRoom3 } from "../../../../enums/MapRoom.js";

/**
 * Checks if a position is within valid bounds of the map room.
 * 
 * @param {number} x - The x-coordinate to check
 * @param {number} y - The y-coordinate to check
 * @returns True if the position is within the valid playable area (excluding edge cells)
 */
export const isValidPosition = (x: number, y: number): boolean => {
  // (Inferno-only, 17 December: the map wraps round, so it has no edge: every cell on it)
  return x >= 0 && x < MapRoom3.WIDTH && y >= 0 && y < MapRoom3.HEIGHT;
};
