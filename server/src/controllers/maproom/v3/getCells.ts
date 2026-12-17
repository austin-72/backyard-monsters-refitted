import { MR3_MOLOCH_TID } from "../../../services/maproom/v3/mr3Tribes.js";
import { User } from "../../../database/models/user.model.js";
import { Status } from "../../../enums/StatusCodes.js";
import { CellSchema } from "../../../schemas/CellSchema.js";
import { postgres } from "../../../server.js";
import { MapRoom3, MapRoomVersion } from "../../../enums/MapRoom.js";
import { WorldMapCell } from "../../../database/models/worldmapcell.model.js";
import { getGeneratedCells, cellKey, lakeFootprints, LAKE_ALT, LAKE_FILL_ALT } from "../../../services/maproom/v3/generateCells.js";
import type { MapCell } from "../../../services/maproom/v3/createCellData.js";
import { EnumYardType } from "../../../enums/EnumYardType.js";
import { createCellData } from "../../../services/maproom/v3/createCellData.js";
import { getDefenderCoords, isDefensiveStructure } from "../../../services/maproom/v3/getDefenderCoords.js";
import { logger } from "../../../utils/logger.js";
import { loadFailureErr, mapRoomDisabledErr } from "../../../errors/errors.js";
import { infernoOnlyConfig } from "../../../config/InfernoOnlyConfig.js";
import { intelTargetOf } from "../../../services/alliance/war.js";
import { mr3AllianceTags } from "../../../services/maproom/v3/ioMr3.js";
import type { KoaController } from "../../../utils/KoaController.js";
import type { CellData } from "../../../types/CellData.js";
import { wrappedRanges, type Coord } from "../../../services/maproom/v3/utils/getCellBounds.js";
import { mr3WildGen } from "../../../services/maproom/v3/mr3Wild.js";
import { generateBaseId } from "../../../utils/generateBaseId.js";
import { Save } from "../../../database/models/save.model.js";
import { getDefenderLevels } from "../../../services/maproom/v3/getDefenderLevels.js";
import { TRIBE_REGEN_TIME } from "../../../config/MapRoom3Config.js";
import { getLastSeen } from "../../../services/maproom/getLastSeen.js";
import { getAllianceRoster } from "../../../services/alliance/allianceData.js";
import { findRelationships } from "../../../services/alliance/relationships.js";
import { BaseType } from "../../../enums/Base.js";
import { devConfig } from "../../../config/GameConfig.js";

/**
 * User fields fetched alongside each WorldMapCell in the DB query for cell owners.
 * Restricted to only what the cell handlers need.
 */
const CELL_OWNER_FIELDS = [
  "userid",
  "username",
  "pic_square",
  "alliance_id",
  "save.points",
  "save.basevalue",
  // Inferno-only: a Map Room 3 home isn't the save's cell (services/maproom/v3/ioMr3.ts): its protection, damage and
  // attack come from the owner's main yard (playerCell)
  "save.protected",
  "save.damage",
  "save.attackid",
  "save.attacks",
] as const;

/**
 * Save fields fetched alongside each WorldMapCell in the DB query.
 * Restricted to only what the cell handlers need to.
 */
const CELL_SAVE_FIELDS = [
  "*",
  "save.basesaveid",
  "save.damage",
  "save.destroyed",
  "save.level",
  "save.protected",
  "save.points",
  "save.basevalue",
  "save.attackid",
  "save.attacks",
] as const;

/**
 * Fields loaded off the requesting player's own save.
 */
const OWN_SAVE_FIELDS = ["save.basesaveid", "save.worldid"] as const;

const MAX_CELLS_PER_REQUEST = 4250;

export const getMapRoomCells: KoaController = async (ctx) => {
  try {
    if (!devConfig.maproom) throw mapRoomDisabledErr();
    
    const { cellids } = CellSchema.parse(ctx.request.body);

    if (cellids && cellids.length > MAX_CELLS_PER_REQUEST) {
      ctx.status = Status.BAD_REQUEST;
      ctx.body = { error: `Maximum ${MAX_CELLS_PER_REQUEST} cells per request` };
      return;
    }

    const user: User = ctx.authUser;

    await postgres.em.populate(user, ["save"], { fields: OWN_SAVE_FIELDS });

    const save = user.save;

    if (!save) {
      ctx.status = Status.OK;
      ctx.body = { celldata: [] };
      return;
    }

    const worldid = save.worldid;

    if (!worldid || !cellids?.length) {
      ctx.status = Status.OK;
      ctx.body = { celldata: [] };
      return;
    }

    // Note: the client uses 1-based cell IDs (MapRoom3.ts: CalculateCellId: y * width + x + 1)
    // so that cellId 0 can serve as a "no cell" sentinel for uninitialized AS3 ints.
    // Subtract 1 here to convert back to 0-based grid coordinates.
    const requestedCoords: Coord[] = cellids.map((id) => {
      const zeroBasedId = id - 1;
      return {
        x: zeroBasedId % MapRoom3.WIDTH,
        y: Math.floor(zeroBasedId / MapRoom3.WIDTH),
      };
    });

    const generateCells = getGeneratedCells();

    // =========================================================================
    // PHASE 1: Collect coordinates for requested cells + generated defenders
    // =========================================================================
    const coords = new Map<string, Coord>();

    for (const { x, y } of requestedCoords) {
      const key = `${x},${y}`;
      coords.set(key, { x, y });

      const genCell = generateCells.get(cellKey(x, y));

      // If this is a defender, find and add its parent structure + all siblings
      if (genCell?.type === EnumYardType.FORTIFICATION) {
        for (const [px, py] of getDefenderCoords(x, y)) {
          const parentCell = generateCells.get(cellKey(px, py));
          if (isDefensiveStructure(parentCell?.type)) {
            // Add parent
            coords.set(`${px},${py}`, { x: px, y: py });
            // Add all defenders around the parent (siblings)
            for (const [dx, dy] of getDefenderCoords(px, py)) {
              const dKey = `${dx},${dy}`;
              if (!coords.has(dKey)) {
                coords.set(dKey, { x: dx, y: dy });
              }
            }
            break;
          }
        }
      }

      // Add defender positions for cells that have them (strongholds, resources)
      for (const [relX, relY] of getDefenderCoords(x, y, genCell?.type)) {
        const relKey = `${relX},${relY}`;
        if (!coords.has(relKey)) {
          coords.set(relKey, { x: relX, y: relY });
        }
      }
    }

    // =========================================================================
    // PHASE 2: Single DB query using bounding box
    // =========================================================================
    const coordsList = [...coords.values()];

    // (Inferno-only, 17 December: the map wraps round, so the cells asked for near a side are near both its ends: the
    // ranges the shortest way round, wrappedRanges)
    const pad = infernoOnlyConfig.enabled ? 8 : 1;
    const xRanges = wrappedRanges(coordsList.map((c) => c.x), MapRoom3.WIDTH, pad);
    const yRanges = wrappedRanges(coordsList.map((c) => c.y), MapRoom3.HEIGHT, pad);
    const boxes = xRanges.flatMap(([x0, x1]) => yRanges.map(([y0, y1]) => ({ x: { $gte: x0, $lte: x1 }, y: { $gte: y0, $lte: y1 } })));

    const dbCells = await postgres.em.find(
      WorldMapCell,
      {
        world: worldid,
        map_version: MapRoomVersion.V3,
        $or: boxes,
      },
      { populate: ["save"], fields: CELL_SAVE_FIELDS },
    );

    // Player-owned cells take priority over tribe outposts at the same coordinate.
    const dbCellsByCoord = new Map<string, (typeof dbCells)[number]>();

    for (const cell of dbCells) {
      const key = `${cell.x},${cell.y}`;
      if (!dbCellsByCoord.has(key) || cell.uid > 0) dbCellsByCoord.set(key, cell);
    }

    let hasExpiredCells = false;

    // Lazy-delete expired destroyed outpost cells and remove them from dbCellsByCoord
    // so Phase 5 treats those positions as empty and repopulates from generated data.
    for (const [key, dbCell] of dbCellsByCoord) {
      if (!dbCell.destroyed_at) continue;
      // (Inferno-only, 17 December, the user's: a wrecked tribe yard moves 12 hours on, somewhere else: mr3Wild, not here)
      if (infernoOnlyConfig.enabled) continue;
      if (Date.now() - dbCell.destroyed_at.getTime() < TRIBE_REGEN_TIME) continue;

      if (dbCell.save) postgres.em.remove(dbCell.save);
      
      postgres.em.remove(dbCell);
      dbCellsByCoord.delete(key);
      hasExpiredCells = true;
    }

    if (hasExpiredCells) await postgres.em.flush();

    // =========================================================================
    // PHASE 3: Process player-owned structures - add defender coords + levels
    // =========================================================================
    const defenderPositions = new Set<string>();
    const playerDefenderLevels = new Map<string, number>();

    for (const dbCell of dbCells) {
      // Handle any player-owned defensive structure (PLAYER, STRONGHOLD, RESOURCE)
      // (Inferno-only: no defender cells around a player's home, the user's #11)
      if (dbCell.uid && isDefensiveStructure(dbCell.base_type) && !(infernoOnlyConfig.enabled && dbCell.base_type === EnumYardType.PLAYER)) {
        const defenderCoords = getDefenderCoords(dbCell.x, dbCell.y);
        const defenderLevels = getDefenderLevels(dbCell.base_type);

        for (let i = 0; i < defenderCoords.length; i++) {
          const [relX, relY] = defenderCoords[i];
          const relKey = `${relX},${relY}`;
          defenderPositions.add(relKey);

          if (defenderLevels) playerDefenderLevels.set(relKey, defenderLevels[i]);
        }
      }
    }

    // =========================================================================
    // PHASE 4: Batch load all cell owners in a single query
    // =========================================================================
    const ownerIds = [...new Set(dbCells.map((cell) => cell.uid).filter(Boolean))];

    const [ownersList, lastSeenMap] = await Promise.all([
      postgres.em.find(User, { userid: { $in: ownerIds } }, {
        populate: ["save"],
        fields: CELL_OWNER_FIELDS,
      }),
      getLastSeen(ownerIds, BaseType.MAIN),
    ]);

    const cellOwners = new Map(ownersList.map((u) => [u.userid, u]));

    ctx.state.lastSeen = lastSeenMap;

    const allianceIds = new Set<number>();

    if (user.alliance_id) allianceIds.add(user.alliance_id);
    
    for (const owner of cellOwners.values()) {
      if (owner.alliance_id) allianceIds.add(owner.alliance_id);
    }

    const alliancedata = await getAllianceRoster([...allianceIds]);

    ctx.state.relationships = await findRelationships(user.alliance_id, [...allianceIds]);

    // (Inferno-only: tags and Intel Network's marks for playerCell)
    if (infernoOnlyConfig.enabled) {
      ctx.state.ioIntelTarget = await intelTargetOf(user.alliance_id).catch(() => 0);
      ctx.state.allianceTags = await mr3AllianceTags([...allianceIds]);
    }

    // =========================================================================
    // PHASE 5: Build cell data for all coordinates
    // =========================================================================
    const cellsToReturn = new Map<string, CellData>();

    // (Inferno-only, 17 December: a tribe yard shows its own damage, a wrecked one wrecked for the 12 hours it stays
    // before it moves (mr3Wild): their yards' saves, by the cells' base ids, in one query)
    const wildSaves = new Map<string, { damage: number; destroyed: number }>();
    if (infernoOnlyConfig.enabled) {
      const ids: string[] = [];
      for (const [key, { x, y }] of coords) {
        if (dbCellsByCoord.has(key)) continue;
        if (mr3WildGen(worldid, x, y)?.type === EnumYardType.OUTPOST) ids.push(generateBaseId(worldid, x, y, MapRoomVersion.V3));
      }
      if (ids.length) {
        const saves = await postgres.em.find(Save, { baseid: { $in: ids }, type: "tribe" }, { fields: ["baseid", "damage", "destroyed"] as never });
        for (const sv of saves) wildSaves.set(String(sv.baseid), { damage: Number(sv.damage) || 0, destroyed: Number(sv.destroyed) || 0 });
      }
    }

    for (const [key, { x, y }] of coords) {
      if (cellsToReturn.has(key)) continue;

      let cell: MapCell;
      
      const dbCell = dbCellsByCoord.get(key);
      const genCell = mr3WildGen(worldid, x, y);

      const isBorder = x < 0 || x >= MapRoom3.WIDTH || y < 0 || y >= MapRoom3.HEIGHT;

      if (!isBorder && defenderPositions.has(key) && !dbCell?.uid) {
        // Tribe outpost at a fortification position - defender wins
        cell = new WorldMapCell(undefined, x, y, 0);
        cell.base_type = EnumYardType.FORTIFICATION;
      } else if (dbCell) {
        // (Inferno-only, 17 December: a wrecked tribe yard stays where it is, wrecked, for its 12 hours: mr3Wild)
        if (dbCell.destroyed_at && !(infernoOnlyConfig.enabled && !dbCell.uid && dbCell.base_type === EnumYardType.OUTPOST)) {
          cell = new WorldMapCell(undefined, dbCell.x, dbCell.y, dbCell.terrainHeight);
        } else {
          cell = dbCell;
        }
      } else {
        if (isBorder) {
          cell = new WorldMapCell(undefined, x, y, 100);
          cell.base_type = EnumYardType.BORDER;
        } else if (defenderPositions.has(key)) {
          cell = new WorldMapCell(undefined, x, y, 0);
          cell.base_type = EnumYardType.FORTIFICATION;
        } else if (genCell) {
          let alt = genCell.altitude;
          // (Inferno-only: a lava lake that a player's home now stands in, from before the lakes, isn't drawn)
          if (genCell.lake && alt !== undefined && alt >= LAKE_ALT && alt < LAKE_FILL_ALT) {
            const under = lakeFootprints.get(cellKey(x, y)) ?? [];
            if (under.some((k) => { const d = dbCellsByCoord.get(`${k >> 16},${k & 0xffff}`); return !!d && d.uid > 0 && !d.destroyed_at; })) alt = 0;
          }
          cell = new WorldMapCell(undefined, genCell.x, genCell.y, alt);
          cell.base_type = genCell.type || 0;
          if (genCell.type === EnumYardType.OUTPOST) {
            const ws = wildSaves.get(generateBaseId(worldid, x, y, MapRoomVersion.V3));
            if (ws) (cell as unknown as { save: unknown }).save = ws;
          }
        } else {
          cell = new WorldMapCell(undefined, x, y, 0);
        }
      }

      const cellData = await createCellData(cell, worldid, ctx, cellOwners);

      // Override defender levels: player-owned take priority, then generated
      if (playerDefenderLevels.has(key)) {
        cellData.l = playerDefenderLevels.get(key);
      } else if (genCell?.level && !cell.uid && !(genCell.type === EnumYardType.OUTPOST && cellData.tid === MR3_MOLOCH_TID)) {
        // (17 December: not a tribe yard of Moloch's: it is at his level, tribeOutpostCell)
        cellData.l = genCell.level;
      }

      cellsToReturn.set(key, cellData);
    }

    ctx.status = Status.OK;
    ctx.body = { celldata: [...cellsToReturn.values()], alliancedata };
  } catch (error) {
    logger.error(`Error in getMapRoomCells: ${error}`);
    throw loadFailureErr();
  }
};
