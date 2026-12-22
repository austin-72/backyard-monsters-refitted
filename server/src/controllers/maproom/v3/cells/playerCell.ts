import type { Context } from "koa";
import type { Loaded } from "@mikro-orm/core";
import type { User } from "../../../../database/models/user.model.js";
import type { WorldMapCell } from "../../../../database/models/worldmapcell.model.js";
import type { CellData } from "../../../../types/CellData.js";
import { EnumBaseRelationship } from "../../../../enums/EnumBaseRelationship.js";
import { cellRelationship } from "../../../../services/alliance/relationships.js";
import { calculateBaseLevel } from "../../../../services/base/calculateBaseLevel.js";
import { mr3Perks } from "../../../../services/maproom/v3/mr3Powerups.js";
import { PLAYER_RANGE, STRUCTURE_RANGE } from "../../../../config/MapRoom3Config.js";
import { EnumYardType } from "../../../../enums/EnumYardType.js";
import { getCurrentDateTime } from "../../../../utils/getCurrentDateTime.js";
import { isAttackActive } from "../../../../services/base/isAttackActive.js";
import { infernoOnlyConfig } from "../../../../config/InfernoOnlyConfig.js";

export type PlayerCellFields = "*" | "save.level" | "save.protected" | "save.damage" | "save.attackid" | "save.attacks";

export type PlayerCellOwner = Loaded<
  User,
  "save",
  "userid" | "username" | "pic_square" | "alliance_id" | "save.points" | "save.basevalue"
>;

type Cell = Loaded<WorldMapCell, "save", PlayerCellFields>;

/**
 * Handles the player's cell data on the world map for Map Room v3.
 *
 * Retrieves the current player's cell details if the cell belongs to them.
 * Otherwise, retrieves the cell details of other players on the world map.
 * Data for a player cell comes from both the world map cell and the player's save data.
 *
 * @param {Context} ctx - The Koa context object.
 * @param {Cell} cell - The world map cell, with the save fields this handler reads.
 * @param {Map<number, PlayerCellOwner>} cellOwners - Pre-loaded map of user IDs to cell owners.
 */
export const playerCell = async (ctx: Context, cell: Cell, cellOwners: Map<number, PlayerCellOwner>): Promise<CellData> => {
  const [cellX, cellY] = [cell.x, cell.y];

  const currentUser: User = ctx.authUser;
  const { lastSeen = new Map(), relationships = new Map() } = ctx.state;

  const mine = currentUser.userid === cell.uid;
  // (19 December, the overnight hunt: the viewer's own save is read with two fields only now (getCells), so their own
  // home showed level 1, no damage, no shield: the owners' batch has them as anyone else)
  const cellOwner = cellOwners.get(cell.uid) ?? (mine ? currentUser : undefined);

  // (Inferno-only: a Map Room 3 home isn't the save's cell, services/maproom/v3/ioMr3.ts: its yard is the owner's main yard)
  const cellSave = (cell.save ?? (infernoOnlyConfig.enabled && cell.base_type === EnumYardType.PLAYER ? cellOwner?.save : null)) as typeof cell.save;

  // We render an empty cell if the owner is not found or doesn't have save data
  if (!cellSave || !cellOwner?.save) return { x: cell.x, y: cell.y, i: 0 };

  const points = cellOwner.save.points;
  const basevalue = cellOwner.save.basevalue;

  const playerLevel = calculateBaseLevel(points, basevalue);
  const structureLevel = cellSave.level ?? 0;

  const structureRange = STRUCTURE_RANGE[cell.base_type];

  let range = 0;
  let harvest = false;

  if (structureRange) {
    range = structureRange[structureLevel];
  } else if (cell.base_type === EnumYardType.PLAYER) {
    range = PLAYER_RANGE;
  }
  // (Inferno-only, 22 December, the user's: the alliance's Declare War: one's own places reach 2 cells further, as the
  // server's price and armies count them (mr3AttackPrice); read once a request. Others' show their own reach: a rival's
  // Declare War isn't given away)
  if (infernoOnlyConfig.enabled && mine && range > 0) {
    ctx.state.ioMr3Perks ??= mr3Perks(currentUser.userid);
    const perks = await (ctx.state.ioMr3Perks as ReturnType<typeof mr3Perks>);
    range += perks.reach;
    // (and Harvest Moon: one's resource outposts make a quarter more, so the card's rate says so)
    harvest = perks.harvest > 1 && cell.base_type === EnumYardType.RESOURCE;
  }

  const altitude = 5 + (cellX * 73 + cellY * 31) % 45;

  const currentTime = getCurrentDateTime();
  const homeCell = cell.base_type === EnumYardType.PLAYER;

  let isProtected = false;

  // (Inferno-only, 18 December, the pre-launch list's #22: a resource outpost or stronghold just taken is protected for
  // an hour too (takeoverCellMR3), and its card says so)
  if (homeCell || (infernoOnlyConfig.enabled && (cell.base_type === EnumYardType.RESOURCE || cell.base_type === EnumYardType.STRONGHOLD)))
    isProtected = cellSave.protected > 0 && cellSave.protected > currentTime;

  const online = homeCell && (lastSeen.get(cell.uid) ?? 0) >= currentTime - 60;
  // (Inferno-only, 19 December, the list's #13: a held place being attacked is locked too, not only a home: the card
  // says "being attacked now" and its Attack waits, for everyone, not only Intel's watchers)
  const isUnderAttack = (homeCell || infernoOnlyConfig.enabled) && isAttackActive(cellSave);

  let locked = 0;
  // (Inferno-only: a player who is online can be attacked, as on Map Room 2; one being attacked can't)
  if ((online && !infernoOnlyConfig.enabled) || isUnderAttack) locked = 1;
  if (mine) locked = 0;

  const allianceId = cellOwner.alliance_id ?? 0;

  // (Inferno-only, the user's #39 and #40: the owner's alliance tag before their name, as on Map Room 2; and while the
  // viewer's alliance's Intel Network watches the owner's alliance, their yard being attacked now (ua) and when its
  // protection ends (pe): services/alliance/war.ts)
  const tag = infernoOnlyConfig.enabled && allianceId ? (ctx.state.allianceTags as Map<number, string> | undefined)?.get(allianceId) ?? "" : "";
  const intelOn = infernoOnlyConfig.enabled && !mine && Number(ctx.state.ioIntelTarget) > 0 && Number(allianceId) === Number(ctx.state.ioIntelTarget);

  const relationship = mine
    ? EnumBaseRelationship.SELF
    : cellRelationship(currentUser.alliance_id, allianceId, relationships);

  return {
    uid: cellOwner.userid,
    b: cell.base_type,
    bid: cell.baseid,
    n: tag ? `[${tag}] ${cellOwner.username}` : cellOwner.username,
    tid: 0,
    x: cell.x,
    y: cell.y,
    i: altitude,
    l: cell.base_type !== EnumYardType.PLAYER ? structureLevel : playerLevel,
    fbid: "",
    pl: 0,
    r: range,
    dm: cellSave?.damage ?? 0,
    lo: locked,
    fr: 0,
    p: isProtected ? 1 : 0,
    d: (cellSave?.damage ?? 0) >= 90 ? 1 : 0,
    t: 0,
    rel: relationship,
    aid: allianceId || undefined,
    pic_square: cellOwner.pic_square ?? undefined,
    ...(harvest && { hm: 1 }),
    ...(intelOn && { it: 1, ua: isUnderAttack || (!homeCell && isAttackActive(cellSave)) ? 1 : 0, pe: isProtected ? Number(cellSave.protected) : 0 }),
  };
};
