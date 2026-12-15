import { withHousedCounts } from "../../../../services/base/defenderHealth.js";
import type { Context } from "koa";
import type { Loaded } from "@mikro-orm/core";
import type { User } from "../../../../database/models/user.model.js";
import type { WorldMapCell } from "../../../../database/models/worldmapcell.model.js";
import { calculateBaseLevel } from "../../../../services/base/calculateBaseLevel.js";
import { getCurrentDateTime } from "../../../../utils/getCurrentDateTime.js";
import { MapRoomCell } from "../../../../enums/MapRoom.js";
import { infernoOnlyConfig } from "../../../../config/InfernoOnlyConfig.js";
import { pendingInviteThread } from "../../../../services/maproom/v2/relocateInvites.js";
import { isAttackActive } from "../../../../services/base/isAttackActive.js";
import { isUnder, underworldOn } from "../../../../services/maproom/v2/underworld.js";
import { liveAttacksOn } from "../../../../services/replays/liveAttacks.js";

export type UserCellFields =
  | "*"
  | "save.locked"
  | "save.protected"
  | "save.damage"
  | "save.empirevalue"
  | "save.flinger"
  | "save.catapult"
  | "save.resources"
  | "save.monsters"
  | "save.attackid"
  | "save.attacks";

export type UserCellOwner = Loaded<User, "save", "userid" | "username" | "pic_square" | "alliance_id" | "save.points" | "save.basevalue">;

type Cell = Loaded<WorldMapCell, "save", UserCellFields>;

/**
 * Handles the user's homecell & outpost data on the world map.
 *
 * Retrives the current user's homecell details if the cell belongs to them.
 * Otherwise, retrieves the homecell details of all other users on the world map.
 * Data for a homeCell comes from both the world map cell and the user's save data.
 *
 * @param {Context} ctx - The Koa context object.
 * @param {Cell} cell - The world map cell, with the save fields this handler reads.
 * @param {Map<number, UserCellOwner>} cellOwners - Pre-loaded map of user IDs to cell owners.
 */
export const userCell = async (ctx: Context, cell: Cell, cellOwners: Map<number, UserCellOwner>) => {
  const currentUser: User = ctx.authUser;
  const { lastSeen } = ctx.state;

  const mine = currentUser.userid === cell.uid;
  const cellOwner = mine ? currentUser : cellOwners.get(cell.uid);

  const cellSave = cell.save;
  if (!cellSave || !cellOwner?.save) return;

  const currentTime = getCurrentDateTime();

  const homeCell = cell.base_type === MapRoomCell.HOMECELL;
    
  const online = homeCell && (lastSeen.get(cell.uid) ?? 0) >= currentTime - 60;
  const isUnderAttack = homeCell && isAttackActive(cellSave);

  let locked = cellSave.locked;
  // (18 October: with live attacks on, a player online can be attacked: services/replays/liveAttacks.ts)
  if ((online && !liveAttacksOn()) || isUnderAttack) locked = 1;
  if (mine) locked = 0;

  const points = cellOwner.save.points;
  const basevalue = cellOwner.save.basevalue;
  const baseLevel = calculateBaseLevel(points, basevalue);

  const isProtected = cellSave.protected > 0 && cellSave.protected > currentTime;
  const protectionExpired = cellSave.protected > 0 && cellSave.protected <= currentTime;

  const damage = protectionExpired ? 0 : cellSave.damage;

  // The owner's map shows a pending relocation invite on their outpost (and can revoke it from there).
  const pendingInvite =
    infernoOnlyConfig.enabled && mine && cell.base_type === MapRoomCell.OUTPOST
      ? ctx.state.pendingInvites instanceof Map
        ? (ctx.state.pendingInvites as Map<string, number>).get(cell.baseid ?? "") ?? 0
        : await pendingInviteThread(cell.baseid, currentUser.userid)
      : 0;

  const intelOn = !mine && Number(ctx.state.ioIntelTarget) > 0 && Number(cellOwner.alliance_id) === Number(ctx.state.ioIntelTarget);

  // Inferno-only: an underworld outpost has no Flinger and a range of 1 (the game works it out from u: 1).
  const under = underworldOn() && isUnder(cell.x, cell.y);

  return {
    ...(under && { u: 1 }),
    uid: cellOwner.userid,
    b: cell.base_type,
    pi: pendingInvite,
    bid: cell.baseid,
    aid: cellOwner.alliance_id,
    i: cell.terrainHeight,
    v: cellSave.empirevalue,
    mine: mine ? 1 : 0,
    f: under ? 1 : cellSave.flinger,
    c: cellSave.catapult,
    n: cellOwner.username,
    fr: 0,
    p: isProtected ? 1 : 0,
    // (QoL #63: until when, so the map can say how long is left)
    ...(isProtected ? { pu: cellSave.protected } : {}),
    r: cellSave.resources,
    // Counts, always: the map gives a player their own monsters to attack with, and a yard that was
    // raided stores its survivors with their health (see defenderHealth.ts).
    m: withHousedCounts(cellSave.monsters) || {},
    l: baseLevel,
    d: damage >= 90 ? 1 : 0,
    lo: locked,
    dm: damage,
    pic_square: cellOwner.pic_square,
    // (Inferno-only, 15 December: the viewer's Intel Network watches this yard's alliance: it is marked (it), and so is
    // an attack on it now (ua), outposts' too: services/alliance/war.ts)
    ...(intelOn && { it: 1, ua: isAttackActive(cellSave) ? 1 : 0 }),
  };
};
