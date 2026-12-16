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

  // Inferno-only (15 December, the user's #13): every Map Room 3 yard is an Inferno tribe's, the same yards as Map Room
  // 2's wild yards (tribeSaveV2's fetchTribeData: the devil versions, with any layout an admin designed), at the
  // structure's own level; the tribe is the original's for the cell ((x + y) % 4). The save keeps the structure's own
  // wmid (RESOURCE, STRONGHOLD, FORTIFICATION; a tribe outpost its tribe's), which baseSave's takeover reads; the game
  // is sent the tribe's (baseLoad).
  if (infernoOnlyConfig.enabled && structureType !== undefined) {
    const tribeIndex = (cellX + cellY) % Tribes.length;
    const level =
      structureType === EnumYardType.OUTPOST || structureType === EnumYardType.FORTIFICATION
        ? genCell!.level ?? 45
        : calculateStructureLevel(cellX, cellY, structureType);
    const { tribeSave } = fetchTribeData(tribeIndex, level);
    return postgres.em.create(Save, {
      ...tribeSave,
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