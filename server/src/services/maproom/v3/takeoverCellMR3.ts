import { getDefenderCoords } from "./getDefenderCoords.js";
import { BaseType } from "../../../enums/Base.js";
import { EnumYardType } from "../../../enums/EnumYardType.js";
import { Save } from "../../../database/models/save.model.js";
import { User } from "../../../database/models/user.model.js";
import { WorldMapCell } from "../../../database/models/worldmapcell.model.js";
import { postgres, redis } from "../../../server.js";
import {
  IO_MR3_ECONOMY,
  RESOURCE_CAPACITIES,
  RESOURCE_PRODUCTION_RATES,
  STRONGHOLD_BONUSES,
  STRUCTURE_RANGE,
} from "../../../config/MapRoom3Config.js";
import { getCurrentDateTime } from "../../../utils/getCurrentDateTime.js";
import { cellKey, getGeneratedCells } from "./generateCells.js";
import { isMR3Structure } from "./utils/isMR3Structure.js";
import { logger } from "../../../utils/logger.js";
import { MapRoomVersion } from "../../../enums/MapRoom.js";
import { infernoOnlyConfig } from "../../../config/InfernoOnlyConfig.js";
import { questCellTaken } from "../../quests/questHooks.js";

interface ResourceTakeover {
  level: number;
  productionRate: number;
  capacity: number;
  range: number;
  /** Inferno-only: productionRate is of each resource an hour, capacity the storage added */
  io?: number;
}

interface StrongholdTakeover {
  level: number;
  monsterBonus: number;
  towerBonus: number;
  range: number;
}

interface FortificationTakeover {
  level: number;
  fortified?: number;
  weakened?: number;
}

export type TakeoverData = ResourceTakeover | StrongholdTakeover | FortificationTakeover;
export type TakeoverResult = Promise<TakeoverData | null>;

/**
 * Processes an MR3 takeover when a tribe/WM base is captured (damage >= 90, over = 1).
 *
 * Transfers cell ownership to the attacking player, updates the Save and WorldMapCell,
 * adds the cell to the user's outposts, and returns the takeover data object for the
 * client's MapRoom3OutpostSecured popup.
 *
 * Only processes V3 cells - returns null for non-MR3 saves to avoid conflicting with
 * the MR2 explicit takeoverCell endpoint.
 *
 * @param {Save} baseSave - The captured tribe base save
 * @param {User} user - The attacking user
 * @param {Save} userSave - The attacking user's home save
 * @returns {Promise<TakeoverData | null>} Takeover data for the response, or null
 */
/** Inferno-only (#22): seconds a resource outpost or stronghold just taken can't be attacked (defenders: none). */
export const MR3_TAKEN_PROTECTION = 3600;

export const takeoverCellMR3 = async (baseSave: Save, user: User, userSave: Save): TakeoverResult => {
  if (!infernoOnlyConfig.enabled || !isMR3Structure(baseSave.wmid)) return takeoverCellMR3Inner(baseSave, user, userSave);
  // (Inferno-only, 18 December, the pre-launch list's #5, "sure, fix": one takeover of a place at a time, and none of a
  // place someone else took while this attack was on: two attacking the same wild place, the first to finish has it,
  // the second gets nothing (the save untouched). Checked before anything of the save is changed.)
  const baseid = baseSave.baseid;
  const lock = `mr3:takeover:${baseid}`;
  if ((await redis.set(lock, String(user.userid), "EX", "20", "NX")) !== "OK") {
    logger.info(`MR3 takeover of ${baseid} by ${user.userid} refused: another takeover of it under way`);
    return null;
  }
  try {
    const fresh = await postgres.em.fork().findOne(WorldMapCell, { baseid, map_version: MapRoomVersion.V3 }, { fields: ["uid"] });
    const began = await redis.get(`mr3:atkholder:${user.userid}:${baseid}`).catch(() => null);
    const holderNow = Math.max(0, Number(fresh?.uid) || 0);
    if (holderNow === user.userid) return null;
    if (began !== null && Math.max(0, Number(began) || 0) !== holderNow) {
      logger.info(`MR3 takeover of ${baseid} by ${user.userid} refused: taken by ${holderNow} meanwhile (was ${began})`);
      return null;
    }
    return await takeoverCellMR3Inner(baseSave, user, userSave);
  } finally {
    if ((await redis.get(lock).catch(() => null)) === String(user.userid)) await redis.del(lock).catch(() => 0);
  }
};

const takeoverCellMR3Inner = async (baseSave: Save, user: User, userSave: Save): TakeoverResult => {
  const { baseid, wmid, level } = baseSave;

  if (!isMR3Structure(wmid)) return null;

  // (Inferno-only: Map Room 3's cell only, never a Map Room 2 one with the same id)
  const cell = await postgres.em.findOne(WorldMapCell, infernoOnlyConfig.enabled ? { baseid, map_version: MapRoomVersion.V3 } : { baseid });

  if (!cell) {
    logger.error(`WorldMapCell not found for baseid: ${baseid}`);
    return null;
  }

  const previousSaveUserId = baseSave.saveuserid;

  // Transfer ownership of the save
  baseSave.saveuserid = user.userid;
  baseSave.userid = userSave.userid;
  baseSave.homebaseid = userSave.homebaseid;
  baseSave.name = userSave.name;
  baseSave.type = BaseType.OUTPOST;
  baseSave.mapversion = MapRoomVersion.V3;
  baseSave.damage = 0;
  // (Inferno-only, 17 December: the last owner's repairs (rE) stop: the new owner's start when they look at it, mr3Repair.ts)
  if (infernoOnlyConfig.enabled && baseSave.buildingdata && typeof baseSave.buildingdata === "object") {
    const kept: Record<string, unknown> = {};
    for (const [k, b] of Object.entries(baseSave.buildingdata as Record<string, Record<string, unknown>>)) {
      if (b && typeof b === "object" && b.rE !== undefined) {
        const { rE: _rE, ...rest } = b;
        kept[k] = rest;
      } else kept[k] = b;
    }
    baseSave.buildingdata = kept as never;
  }
  baseSave.resources = {};
  baseSave.monsters = {};
  baseSave.attacks = [];
  baseSave.tutorialstage = 205;
  baseSave.createtime = getCurrentDateTime();
  baseSave.takeoverDate = new Date();

  // Clean up previous owner's save if the cell was player-owned
  const previousOwner = await postgres.em.findOne(
    User,
    { userid: previousSaveUserId },
    { populate: ["save"] },
  );

  // (Inferno-only: Map Room 3's holdings are their cells, never in the save's outpost list, Map Room 2's:
  // services/maproom/v3/ioMr3.ts; a cell taken counts for the quests as Map Room 2's do)
  if (infernoOnlyConfig.enabled) {
    // (18 December, #22, "damage protection for 1 hour for anything taken (except defenders)")
    if (wmid !== EnumYardType.FORTIFICATION) baseSave.protected = getCurrentDateTime() + MR3_TAKEN_PROTECTION;
    cell.uid = user.userid;
    cell.base_type = wmid;
    postgres.em.persist([cell, baseSave, userSave]);
    await postgres.em.flush();
    await redis.del(`mr3:atkholder:${user.userid}:${baseid}`).catch(() => 0);
    logger.info(`MR3 takeover: ${user.userid} took ${baseid} (${wmid}, level ${level}) from ${previousSaveUserId > 0 ? previousSaveUserId : "the wild"}`);
    // (Map Room 3's places told apart from Map Room 2's in the quests' "lost and found" list: x past 10000)
    await questCellTaken(user.userid, { x: cell.x + 10000, y: cell.y }, { tribe: previousSaveUserId <= 0, level, owner: previousSaveUserId > 0 ? previousSaveUserId : 0 }, false);
  } else if (previousOwner?.save) {
    const { outposts } = previousOwner.save;
    
    previousOwner.save.outposts = outposts.filter(
      ([x, y, id]) => !(x === cell.x && y === cell.y && id === baseid),
    );

    if (previousOwner.save.buildingresources) {
      delete previousOwner.save.buildingresources[`b${baseid}`];
    }

    postgres.em.persist(previousOwner);
  }

  if (!infernoOnlyConfig.enabled) {
    // Update world map cell
    cell.uid = user.userid;
    cell.base_type = wmid;

    userSave.outposts.push([cell.x, cell.y, baseSave.baseid]);
    postgres.em.persist([cell, userSave]);
    await postgres.em.flush();
  }

  switch (wmid) {
    case EnumYardType.RESOURCE:
      // (Inferno-only, 16 December: what the cell really gives here (IO_MR3_ECONOMY: of each resource an hour, banked
      // into the main yard, and storage), not the original's numbers, which the popup said and which don't apply)
      if (infernoOnlyConfig.enabled) {
        return {
          level,
          productionRate: IO_MR3_ECONOMY.perHour[level] ?? 0,
          capacity: IO_MR3_ECONOMY.storage[level] ?? 0,
          range: STRUCTURE_RANGE[EnumYardType.RESOURCE][level],
          io: 1,
        };
      }
      return {
        level,
        productionRate: RESOURCE_PRODUCTION_RATES[level],
        capacity: RESOURCE_CAPACITIES[level],
        range: STRUCTURE_RANGE[EnumYardType.RESOURCE][level],
      };

    case EnumYardType.STRONGHOLD:
      return {
        level,
        monsterBonus: STRONGHOLD_BONUSES[level],
        // (18 December, the user's: no tower damage from strongholds now)
        towerBonus: 0,
        range: STRUCTURE_RANGE[EnumYardType.STRONGHOLD][level],
      };

    case EnumYardType.FORTIFICATION: {
      const cells = getGeneratedCells();

      // (17 December: across the map's sides too: it wraps round)
      for (const [nx, ny] of getDefenderCoords(cell.x, cell.y)) {
        const neighbor = cells.get(cellKey(nx, ny));

        if (!neighbor) continue;

        if (neighbor.type === EnumYardType.RESOURCE || neighbor.type === EnumYardType.STRONGHOLD) {
          return { level, fortified: neighbor.type };
        }
      }

      return { level, weakened: EnumYardType.RESOURCE };
    }

    default:
      return null;
  }
};
