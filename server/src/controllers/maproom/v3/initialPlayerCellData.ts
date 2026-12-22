import { User } from "../../../database/models/user.model.js";
import { Status } from "../../../enums/StatusCodes.js";
import { EnumYardType } from "../../../enums/EnumYardType.js";
import { WorldMapCell } from "../../../database/models/worldmapcell.model.js";
import { MapRoomVersion } from "../../../enums/MapRoom.js";
import { postgres } from "../../../server.js";
import { playerCell } from "./cells/playerCell.js";
import type { KoaController } from "../../../utils/KoaController.js";
import { logger } from "../../../utils/logger.js";
import { infernoOnlyConfig } from "../../../config/InfernoOnlyConfig.js";
import { mr3Home } from "../../../services/maproom/v3/ioMr3.js";

/**
 * Save fields fetched for the player's own cells.
 */
const CELL_SAVE_FIELDS = [
  "*",
  "save.basesaveid",
  "save.level",
  "save.protected",
  "save.damage",
  "save.attackid",
  "save.attacks",
] as const;

/** (22 December) The player's own yard, as playerCell reads a home's owner's (getCells' CELL_OWNER_FIELDS), and its world. */
const OWN_SAVE_FIELDS = [
  "save.basesaveid",
  "save.baseid",
  "save.worldid",
  "save.points",
  "save.basevalue",
  "save.level",
  "save.protected",
  "save.damage",
  "save.attackid",
  "save.attacks",
] as const;

/**
 * Returns the initial cell data for Map Room v3 when player opens the map.
 *
 * Returns ALL player-owned cells (home + outposts + captured defenders) so the
 * client has the complete set before BookmarksManager.Setup() runs. Outposts
 * outside the initial viewport would otherwise be missing from the bookmark
 * header count. Captured FORTIFICATION defenders are included so their
 * m_CellData is pre-populated before the window renders, preventing the tribe
 * appearance that occurs when ClearData() sets m_CellData to null on every
 * map open and the cell hasn't been covered by getCells yet.
 *
 * The home cell (PLAYER type) is always first — the client uses celldata[0]
 * to determine the initial map center point.
 *
 * @param {Context} ctx - Koa context with authenticated user
 * @returns {Promise<void>} Cell data response with all player-owned cells
 */
export const initialPlayerCellData: KoaController = async (ctx) => {
  const user: User = ctx.authUser;
  // (22 December: only what the cells below (playerCell) and the home's making read of the player's yard, not all of it)
  await postgres.em.populate(user, ["save"], { fields: OWN_SAVE_FIELDS });

  const { worldid } = user.save!;
  
  if (!worldid) throw new Error(`${user.username} has no world ID.`);

  // Inferno-only: Map Room 3 is a map beside Map Room 2 (services/maproom/v3/ioMr3.ts): the home is made the first time
  // it opens, and it isn't the save's cell (the main yard's save is read through the owner, below)
  if (infernoOnlyConfig.enabled) await mr3Home(user, user.save!);

  // Fetch all player-owned cells
  const playerCells = await postgres.em.find(
    WorldMapCell,
    {
      uid: user.userid,
      map_version: MapRoomVersion.V3,
      world: worldid,
      base_type: {
        $in: [
          EnumYardType.PLAYER,
          EnumYardType.RESOURCE,
          EnumYardType.STRONGHOLD,
        ],
      },
    },
    { populate: ["save"], fields: CELL_SAVE_FIELDS },
  );

  if (!playerCells.length)
    logger.info(`No MapRoom3 player cells found for user: ${user.username}`);

  const cellOwners = new Map([[user.userid, user]]);

  const celldata = await Promise.all(
    playerCells
      .sort((a, b) => Number(b.base_type === EnumYardType.PLAYER) - Number(a.base_type === EnumYardType.PLAYER))
      .map((cell) => playerCell(ctx, cell, cellOwners)),
  );

  ctx.status = Status.OK;
  ctx.body = { error: 0, celldata };
};
