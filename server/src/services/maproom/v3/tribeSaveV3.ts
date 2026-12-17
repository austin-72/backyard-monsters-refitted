import { Save } from "../../../database/models/save.model.js";
import { postgres } from "../../../server.js";
import { EnumYardType } from "../../../enums/EnumYardType.js";
import {
  STRUCTURE_SAVES,
  OUTPOST_SAVES,
} from "../../../config/MapRoom3Config.js";
import { Tribes } from "../../../enums/Tribes.js";
import { getGeneratedCells, cellKey } from "./generateCells.js";
import { calculateStructureLevel } from "./calculateStructureLevel.js";
import { getDefenderCoords } from "./getDefenderCoords.js";
import { getDefenderLevels } from "./getDefenderLevels.js";
import { getHexNeighborOffsets } from "./getHexNeighborOffsets.js";
import { WorldMapCell } from "../../../database/models/worldmapcell.model.js";
import { MapRoomVersion } from "../../../enums/MapRoom.js";
import { infernoOnlyConfig } from "../../../config/InfernoOnlyConfig.js";
import { fetchTribeData } from "../v2/tribeSaveV2.js";
import { devilify } from "../../../game-data/tribes/devil/devilify.js";
import { molochStronghold } from "../../../game-data/tribes/devil/molochStrongholds.js";
import { MR3_MOLOCH_WMID, mr3CellTribe, mr3MolochLevel } from "./mr3Tribes.js";

/** Bone walls (building 17). */
const WALL = 17;
import { getCurrentDateTime } from "../../../utils/getCurrentDateTime.js";

/**
 * Generates a Save entity for an MR3 procedural structure (stronghold, resource,
 * defender, or tribe outpost) from its baseid.
 *
 * Resolution priority:
 *
 * 1. Player yard defenders: checked first via a DB query for an adjacent PLAYER
 *    yard. Player yards are dynamic, so their defender positions are not in the generated cache
 *
 * 2. Generated OUTPOST: tribe-specific save looked up via OUTPOST_SAVES.
 *    wmid encodes the tribe (tribeIndex * 10 + 1) so the client resolves
 *    L_IDS/K_IDS/A_IDS/D_IDS correctly.
 *
 * 3. Generated structure (STRONGHOLD, RESOURCE, FORTIFICATION): deterministic
 *    level from coordinates, save from STRUCTURE_SAVES.
 *
 * @param {string} baseid - The base ID encoding world hash and cell coordinates
 * @param {string} worldid - The world UUID, used to scope the player yard DB lookup
 * @returns {Promise<Save | null>} A new Save entity for the structure, or null
 */
export const tribeSaveV3 = async (baseid: string, worldid: string): Promise<Save | null> => {
  const cellX = parseInt(baseid.slice(-6, -3));
  const cellY = parseInt(baseid.slice(-3));

  // Check player yard defenders first.
  const neighborCoords = getHexNeighborOffsets(cellY).map(([dx, dy]) => ({
    x: cellX + dx,
    y: cellY + dy,
  }));

  // (Inferno-only: no defender cells around a player's home, the user's #11)
  const parentCell = infernoOnlyConfig.enabled ? null : await postgres.em.findOne(WorldMapCell, {
    $and: [
      { $or: neighborCoords },
      {
        world: worldid,
        base_type: EnumYardType.PLAYER,
        uid: { $gt: 0 },
        map_version: MapRoomVersion.V3,
      },
    ],
  });

  if (parentCell) {
    const defenderCoords = getDefenderCoords(parentCell.x, parentCell.y);
    const defenderIndex = defenderCoords.findIndex(([fx, fy]) => fx === cellX && fy === cellY);

    if (defenderIndex >= 0) {
      const defenderLevels = getDefenderLevels(EnumYardType.PLAYER);
      
      if (!defenderLevels) return null;

      const level = defenderLevels[defenderIndex];
      const defenderSave = STRUCTURE_SAVES[EnumYardType.FORTIFICATION];

      return postgres.em.create(Save, {
        ...defenderSave[level],
        baseid,
        level,
        wmid: EnumYardType.FORTIFICATION,
        worldid,
      }, { partial: true });
    }
  }

  const genCell = getGeneratedCells().get(cellKey(cellX, cellY));
  const structureType = genCell?.type;

  // Inferno-only (15 December, the user's #13): every Map Room 3 yard is an Inferno tribe's (until 16 December the same
  // yards as Map Room 2's wild yards; Map Room 3's own layouts now, below), at the
  // structure's own level; the tribe is the original's for the cell ((x + y) % 4). The save keeps the structure's own
  // wmid (RESOURCE, STRONGHOLD, FORTIFICATION; a tribe outpost its tribe's), which baseSave's takeover reads; the game
  // is sent the tribe's (baseLoad).
  if (infernoOnlyConfig.enabled && structureType !== undefined) {
    const tribe = mr3CellTribe(cellX, cellY);
    const tribeIndex = tribe.moloch ? (cellX + cellY) % Tribes.length : tribe.index;
    // (17 December, the user's "Moloch should be a rare wild monster tribe spawn like in MR2": a tribe yard of Moloch's is
    // one of Map Room 2's Moloch strongholds (the Inferno's own descent yards, Inferno buildings and monsters already,
    // their loot), at Moloch's level nearest the place's (mr3MolochLevel); a stronghold of Moloch's keeps its own layout
    // and is Moloch's to the game (baseLoad's wmid: mr3TribeWmid))
    if (tribe.moloch && structureType === EnumYardType.OUTPOST) {
      const molochLevel = mr3MolochLevel(genCell!.level ?? 45);
      const yard = molochStronghold(molochLevel, tribe.variant);
      return postgres.em.create(Save, {
        ...yard,
        buildingdata: structuredClone(yard.buildingdata ?? {}),
        baseid,
        level: molochLevel,
        wmid: MR3_MOLOCH_WMID,
        worldid,
        savetime: getCurrentDateTime(),
      }, { partial: true });
    }
    const level =
      structureType === EnumYardType.OUTPOST || structureType === EnumYardType.FORTIFICATION
        ? genCell!.level ?? 45
        : calculateStructureLevel(cellX, cellY, structureType);
    // (16 December, the user's: "they should be the regular MR3 bases translated to inferno MR3") the original Map
    // Room 3 layout for the structure and level (a tribe outpost its tribe's), turned into Inferno buildings the way
    // Map Room 2's devil yards are (devilify: Inferno towers, bone walls, half a turn); Map Room 2's devil yard only
    // where Map Room 3 has no layout for that level.
    const template =
      structureType === EnumYardType.OUTPOST
        ? OUTPOST_SAVES[tribeIndex]?.[level]
        : STRUCTURE_SAVES[structureType]?.[level];
    const tribeSave = template ? devilify(template) : fetchTribeData(tribeIndex, level).tribeSave;
    // (its own copy: devilify's is shared by every place of the level)
    const buildingdata = structuredClone(tribeSave.buildingdata ?? {}) as Record<string, Record<string, unknown>>;
    // (16 December, the critics': the original layouts mix wall levels, and the Inferno's walls look different at each
    // level, so a yard looked patched together: every wall at the yard's highest wall level, or its level's tenth)
    if (template) {
      const walls = Object.values(buildingdata).filter((b) => Number(b.t) === WALL);
      const top = Math.max(0, ...walls.map((b) => Number(b.l) || 0));
      const wallLevel = Math.min(5, top || Math.max(1, Math.ceil(level / 10)));
      for (const w of walls) w.l = wallLevel;
      // (16 December, loop 3, the critics': some layouts (the level 50 stronghold, Legionnaire's and Dreadnaut's
      // outposts) have single walls standing alone in the open, read as litter: a wall with nothing within 40 goes)
      // (loop 4: again until none goes, so a pair left alone by the first pass goes too)
      for (let pass = 0; pass < 4; pass++) {
        const all = Object.entries(buildingdata);
        let gone = 0;
        for (const [key, w] of all) {
          if (Number(w.t) !== WALL) continue;
          const wx = Number(w.X);
          const wy = Number(w.Y);
          const near = all.filter(([k, b]) => k !== key && buildingdata[k] && Math.hypot(Number(b.X) - wx, Number(b.Y) - wy) <= 40).length;
          if (near < 2) {
            delete buildingdata[key];
            gone++;
          }
        }
        if (!gone) break;
      }
    }
    return postgres.em.create(Save, {
      ...tribeSave,
      buildingdata,
      baseid,
      level,
      wmid: structureType === EnumYardType.OUTPOST ? tribeIndex * 10 + 1 : structureType,
      worldid,
      savetime: getCurrentDateTime(),
    }, { partial: true });
  }

  if (structureType === EnumYardType.OUTPOST) {
    const tribeIndex = (cellX + cellY) % Tribes.length;
    const level = genCell!.level ?? 0;
    const outpostSave = OUTPOST_SAVES[tribeIndex]?.[level];

    if (!outpostSave) return null;

    // Client uses wmid to look up the tribe via TRIBES.TribeForBaseID(_wmID).
    // L_IDS/K_IDS/A_IDS/D_IDS start at 1/11/21/31, so tribeIndex * 10 + 1
    // gives the first nid of each tribe's range and resolves correctly.
    const wmid = tribeIndex * 10 + 1;

    return postgres.em.create(Save, {
      ...outpostSave,
      baseid,
      level,
      wmid,
      worldid,
    }, { partial: true });
  }

  if (structureType !== undefined) {
    const tribeSave = STRUCTURE_SAVES[structureType];

    if (!tribeSave) return null;

    const isFortification = structureType === EnumYardType.FORTIFICATION;
    const level = isFortification
      ? genCell!.level ?? 0
      : calculateStructureLevel(cellX, cellY, structureType);

    return postgres.em.create(Save, {
      ...tribeSave[level],
      baseid,
      level,
      wmid: structureType,
      worldid,
    }, { partial: true });
  }

  return null;
};
/**
 * Inferno-only (17 December): a stored Map Room 3 tribe yard (a wild tribe's, type "tribe") whose tribe isn't its
 * place's any more (mr3CellTribe: the places that became Moloch's then, or stopped being). baseModeView makes it again.
 */
export const mr3StaleTribeSave = (save: { baseid?: string | null; type?: string | null; wmid?: number | null }): boolean => {
  if (!infernoOnlyConfig.enabled || save.type !== "tribe" || !save.baseid) return false;
  const id = String(save.baseid);
  const x = parseInt(id.slice(-6, -3));
  const y = parseInt(id.slice(-3));
  if (!Number.isInteger(x) || !Number.isInteger(y)) return false;
  if (getGeneratedCells().get(cellKey(x, y))?.type !== EnumYardType.OUTPOST) return false;
  return Number(save.wmid) !== mr3CellTribe(x, y).wmid;
};
