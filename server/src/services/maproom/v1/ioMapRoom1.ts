import { Maproom } from "../../../database/models/maproom.model.js";
import { User } from "../../../database/models/user.model.js";
import type { Save } from "../../../database/models/save.model.js";
import { BaseType } from "../../../enums/Base.js";
import { Status } from "../../../enums/StatusCodes.js";
import { ClientSafeError } from "../../../middleware/clientSafeError.js";
import { postgres } from "../../../server.js";
import type { NeighbourData } from "../../../types/NeighbourData.js";
import { findOverworldNeighbours } from "./findOverworldNeighbours.js";
import { updateNeighbourData } from "../updateNeighbourData.js";

/**
 * Inferno-only (15 December, the user's): Map Room 1 back beside Map Room 2. Every player is on both: Map Room 2's grid
 * as before, and Map Room 1's list, the Inferno Map Room's look (MAPROOM_INFERNO in the game) with the main yards of
 * players near the player's level (findOverworldNeighbours: 7 levels either way, at most 25), no wild monster yards.
 *
 * The list is kept per player in bym.maproom (as the old Map Room 1's), worked out again after two weeks, or after 30
 * minutes while it holds fewer than 10. A player who attacks another from it is put on the other's list
 * (registerAttacker: revenge), as in the old game.
 *
 * An attack from Map Room 1 (mapversion 1) on a player's main yard has no Flinger range: it is allowed when that player
 * is on the attacker's list (ioMr1CheckTarget). Everything else about it is an attack like any other: protection, the
 * player online, damage protection after, the attack log (Blood Oath points, quests, leaderboards).
 */

/** Lists worked out before Map Room 1 came back (old rows, if any) are worked out again. */
const IO_MR1_SINCE = Date.parse("2026-12-16T00:00:00Z");

const CACHE_VALIDITY_MS = 14 * 24 * 3600 * 1000;
const RETRY_MS = 30 * 60 * 1000;

const refused = (message: string) => new ClientSafeError({ message, status: Status.CONFLICT, data: { io_refused: "mr1" }, isClientFriendly: true });

/** The player's Map Room 1 row, made if missing. */
const rowOf = async (user: User): Promise<Maproom> =>
  (await postgres.em.findOne(Maproom, { userid: user.userid })) ?? (await Maproom.setupMapRoomData(postgres.em, user));

const stale = (row: Maproom, now: number): boolean => {
  const at = row.neighborsLastCalculated ? new Date(row.neighborsLastCalculated).getTime() : 0;
  if (!at || at < IO_MR1_SINCE) return true;
  return now - at > ((row.neighbors ?? []).length < 10 ? RETRY_MS : CACHE_VALIDITY_MS);
};

/** The players never listed: admins and banned accounts. */
const unlisted = async (): Promise<number[]> =>
  (await postgres.em.find(User, { $or: [{ banned: true }, { admin_role: { $ne: null } }] }, { fields: ["userid"] })).map((u) => u.userid);

/** The player's Map Room 1 list, worked out again when due, with each yard's state now. */
export const ioMr1Neighbours = async (user: User, save: Save): Promise<NeighbourData[]> => {
  const row = await rowOf(user);
  const now = Date.now();
  if (stale(row, now)) {
    const found = await findOverworldNeighbours(user, save, { anyMapVersion: true, exclude: await unlisted() });
    // (who attacked whom, and the players put on the list by attacking (revenge), kept)
    const old = new Map((row.neighbors ?? []).map((n) => [n.userid, n]));
    const kept = (row.neighbors ?? []).filter((n) => (n.attacksfrom ?? 0) > 0 && !found.some((f) => f.userid === n.userid));
    row.neighbors = [
      ...kept,
      ...found.map((n) => {
        const was = old.get(n.userid);
        return was ? { ...n, attacksfrom: was.attacksfrom ?? 0, attacksto: was.attacksto ?? 0, retaliatecount: was.retaliatecount ?? 0, attacksTodayCount: was.attacksTodayCount ?? 0, attacksTodayDate: was.attacksTodayDate ?? n.attacksTodayDate } : n;
      }),
    ].slice(0, 25);
    row.neighborsLastCalculated = new Date(now);
    postgres.em.persist(row);
    await postgres.em.flush();
  }
  return updateNeighbourData(row.neighbors ?? [], BaseType.MAIN, user.userid, true);
};

/**
 * An attack sent from Map Room 1 (mapversion 1): only on a player's main yard on the attacker's list (a neighbour, or
 * someone who attacked them: revenge). Throws why not.
 */
export const ioMr1CheckTarget = async (user: User, save: Save): Promise<void> => {
  if (save.type === BaseType.TRIBE) throw refused("There are no wild monster yards on Map Room 1: find them on Map Room 2.");
  if (save.type !== BaseType.MAIN) throw refused("Only main yards are on Map Room 1: attack outposts from Map Room 2.");
  const row = await postgres.em.findOne(Maproom, { userid: user.userid });
  if (!row || !(row.neighbors ?? []).some((n) => Number(n.userid) === Number(save.saveuserid))) {
    throw refused("That yard isn't on your Map Room 1. Open it again to see who is.");
  }
};
