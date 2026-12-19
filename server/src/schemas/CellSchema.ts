import z from "zod";
import { MapRoom3 } from "../enums/MapRoom.js";

/** Only whole cell ids on the Map Room 3 map (1-based: y * width + x + 1). */
const onMap = (v: unknown): number[] =>
  Array.isArray(v) ? v.filter((n): n is number => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= MapRoom3.WIDTH * MapRoom3.HEIGHT) : [];

/**
 * Schema for validating and transforming MR3 cellid's from the client.
 * The client sends data stringified, so we need to convert it back to an array.
 * (Inferno-only, 19 December, the overnight hunt: anything that isn't a list of whole cell ids on the map is left out:
 * non-numbers reached the database as NaN, a non-list threw, and ids off the map were answered with made-up cells.)
 *
 * @type {z.ZodObject}
 */
export const CellSchema = z.object({
  /**
   * The list of cell IDs requested by the client.
   * @type {number[] | undefined}
   */
  cellids: z
    .union([z.string(), z.array(z.unknown())])
    .transform((val) => {
      if (Array.isArray(val)) return onMap(val);
      try {
        return onMap(JSON.parse(val));
      } catch {
        return [];
      }
    })
    .optional(),
});
