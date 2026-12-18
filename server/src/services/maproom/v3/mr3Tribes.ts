import { EnumYardType } from "../../../enums/EnumYardType.js";
import { Tribes } from "../../../enums/Tribes.js";
import { infernoOnlyConfig } from "../../../config/InfernoOnlyConfig.js";
import { calculateStructureLevel } from "./calculateStructureLevel.js";
import { cellKey, getGeneratedCells } from "./generateCells.js";

/**
 * Inferno-only (17 December, the user's: "Moloch should be a rare wild monster tribe spawn like in MR2. Moloch should
 * also own 20% of strongholds"): whose a Map Room 3 place is. The four tribes go by the cell, (x + y) % 4, as the
 * original's; Moloch, the fifth, has:
 *  - about MOLOCH_OUTPOSTS_PER_THOUSAND of every 1000 wild tribe yards: Moloch's own yards, Map Room 2's Moloch
 *    strongholds' (molochStronghold, its levels 46 and 50), about as many to the map's area as Map Room 2 has (about 310
 *    on 400 x 400; Map Room 3 is 250 x 250 with about 5,900 tribe yards: about 120);
 *  - MOLOCH_STRONGHOLD_SHARE of the strongholds, of each level the same share (picked by a fixed hash of the cell, the
 *    same on every world, as the map is), and their defenders: the stronghold's own layout, Moloch's to the game.
 * The same everywhere: the map's cells (wildMonsterCell, tribeOutpostCell), the yard made (tribeSaveV3), the game's
 * wmid (baseLoad), the attack logs (createAttackLog), the minimap.
 */
export const MOLOCH_OUTPOSTS_PER_THOUSAND = 20;
export const MOLOCH_STRONGHOLD_SHARE = 0.2;

/** Map Room 2's Moloch index (tribeForCell's MOLOCH_INDEX) and wmid (the game's TRIBES.M_IDS). */
export const MR3_MOLOCH_INDEX = 5;
export const MR3_MOLOCH_WMID = 51;
/** The game's index for Moloch's picture on Map Room 3 (MapRoom3AssetCache.IO_TRIBES): the cells' tid. */
export const MR3_MOLOCH_TID = 4;

/** A fixed hash of a cell (and a salt), 0 .. 2^32 - 1. */
const cellHash = (x: number, y: number, salt: number): number => {
  let h = (Math.imul(x + 1, 0x9e3779b1) ^ Math.imul(y + 1, 0x85ebca77) ^ Math.imul(salt + 1, 0xc2b2ae3d)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
};

let molochStrongholdKeys: Set<number> | null = null;

/** The strongholds that are Moloch's (their cellKeys): MOLOCH_STRONGHOLD_SHARE of each level, rounded. */
export const mr3MolochStrongholds = (): Set<number> => {
  if (molochStrongholdKeys) return molochStrongholdKeys;
  const byLevel = new Map<number, { key: number; h: number }[]>();
  for (const c of getGeneratedCells().values()) {
    if (c.type !== EnumYardType.STRONGHOLD) continue;
    const level = calculateStructureLevel(c.x, c.y, EnumYardType.STRONGHOLD);
    const list = byLevel.get(level) ?? [];
    list.push({ key: cellKey(c.x, c.y), h: cellHash(c.x, c.y, 7) });
    byLevel.set(level, list);
  }
  const keys = new Set<number>();
  for (const list of byLevel.values()) {
    list.sort((a, b) => a.h - b.h || a.key - b.key);
    const n = Math.round(list.length * MOLOCH_STRONGHOLD_SHARE);
    for (let i = 0; i < n; i++) keys.add(list[i].key);
  }
  molochStrongholdKeys = keys;
  return keys;
};

export interface Mr3CellTribe {
  /** 0-3 the four tribes (Tribes), or MR3_MOLOCH_INDEX. */
  index: number;
  moloch: boolean;
  /** The tribe's wmid, as the game knows tribes: 1, 11, 21, 31, or 51. */
  wmid: number;
  /** The cells' tid (the map's pictures): 0-3, or MR3_MOLOCH_TID. */
  tid: number;
  /** Its name: "Legionnaire" .. "Dreadnaut", or "Moloch" (the game shows the Inferno's names). */
  name: string;
  /** Moloch's: a fixed number of the place, which of its level's yards it is (molochStronghold). */
  variant: number;
}

/** The tribe a Map Room 3 place (x, y) is (Moloch only in Inferno-only mode). */
export const mr3CellTribe = (x: number, y: number): Mr3CellTribe => {
  // (Inferno-only, 17 December, the user's "Didnt work, majority of defenders are not owned by the outpost owner": a
  // defender is of the tribe of the place it stands round, not one of its own from where it stands)
  const own = getGeneratedCells().get(cellKey(x, y));
  if (infernoOnlyConfig.enabled && own?.type === EnumYardType.FORTIFICATION && own.of !== undefined) {
    x = own.of >> 16;
    y = own.of & 0xffff;
  }
  const index = (((x + y) % Tribes.length) + Tribes.length) % Tribes.length;
  let moloch = false;
  if (infernoOnlyConfig.enabled && infernoOnlyConfig.moloch.enabled) {
    const gen = getGeneratedCells().get(cellKey(x, y));
    if (gen?.type === EnumYardType.OUTPOST) moloch = cellHash(x, y, 3) % 1000 < MOLOCH_OUTPOSTS_PER_THOUSAND;
    else if (gen?.type === EnumYardType.STRONGHOLD) moloch = mr3MolochStrongholds().has(cellKey(x, y));
    else if (gen?.type === EnumYardType.FORTIFICATION && gen.of !== undefined) moloch = mr3MolochStrongholds().has(gen.of);
  }
  if (moloch)
    return { index: MR3_MOLOCH_INDEX, moloch, wmid: MR3_MOLOCH_WMID, tid: MR3_MOLOCH_TID, name: "Moloch", variant: cellHash(x, y, 11) % 1000 };
  return { index, moloch, wmid: index * 10 + 1, tid: index, name: Tribes[index], variant: 0 };
};

/** Moloch's level for a wild tribe yard of this level: the nearest of Map Room 2's (infernoOnlyConfig.moloch.levels). */
export const mr3MolochLevel = (level: number): number => {
  const levels = infernoOnlyConfig.moloch.levels;
  return levels.reduce((best, l) => (Math.abs(l - level) < Math.abs(best - level) ? l : best), levels[levels.length - 1]);
};
