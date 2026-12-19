import { postgres, redis } from "../../../server.js";
import { WorldMapCell } from "../../../database/models/worldmapcell.model.js";
import { Save } from "../../../database/models/save.model.js";
import type { User } from "../../../database/models/user.model.js";
import { withYardLock } from "../yardLock.js";
import { MapRoomVersion } from "../../../enums/MapRoom.js";
import { EnumYardType } from "../../../enums/EnumYardType.js";
import { isAttackActive } from "../../base/isAttackActive.js";
import { logPlayerAction } from "../../user/playerLog.js";
import { isTestMode } from "../../admin/testMode.js";
import { mr3AttackingKey, mr3Refusal, mr3SettleLoser } from "./ioMr3.js";
import { logger } from "../../../utils/logger.js";

/**
 * Inferno-only (19 December, the pre-launch list's #47, "abandon a single place"): one of the player's own resource
 * outposts, strongholds or defenders let go to the wild, as Relocate lets go of every place: its cell and yard removed,
 * the map's own place there again. What it made since the last banking is kept for the next load of the main yard (as for
 * a place taken from them, mr3SettleLoser). Refused while it is being attacked, and in test mode. Logged in the player's
 * log ("mr3-abandon") with a copy of its yard, so an admin can see what went.
 */
export const mr3Abandon = async (user: User, x: number, y: number): Promise<{ type: number; level: number }> => {
  if (await isTestMode(user).catch(() => false)) throw mr3Refusal("Places can't be let go of in test mode.");
  const worldid = user.save?.worldid;
  if (!worldid) throw mr3Refusal("Your yard isn't on a world yet.");
  const em = postgres.em.fork();
  const record = await em.findOne(WorldMapCell, { world: worldid, x, y, map_version: MapRoomVersion.V3, uid: user.userid });
  if (!record || ![EnumYardType.RESOURCE, EnumYardType.STRONGHOLD, EnumYardType.FORTIFICATION].includes(Number(record.base_type))) {
    throw mr3Refusal("That isn't one of your places.");
  }
  const baseid = record.baseid ? String(record.baseid) : "";
  // (the overnight hunt: under the yard's own lock, as attack loads take it (baseLoad): an attack loaded between the
  // check and the delete was charged, then found its yard gone)
  return baseid ? withYardLock(baseid, () => abandonLocked(user, worldid, x, y, record, baseid)) : abandonLocked(user, worldid, x, y, record, baseid);
};

const abandonLocked = async (user: User, worldid: string, x: number, y: number, record: WorldMapCell, baseid: string): Promise<{ type: number; level: number }> => {
  const em = postgres.em.fork();
  const save = baseid ? await em.findOne(Save, { baseid, saveuserid: user.userid }, { orderBy: { basesaveid: "asc" } }) : null;
  const attacking = baseid ? await redis.get(mr3AttackingKey(baseid)).catch(() => null) : null;
  if ((save && isAttackActive(save)) || attacking) throw mr3Refusal("That place is being attacked right now. Try again once the attack is over.");
  // (the same lock a takeover takes, so neither runs over the other)
  const lock = `mr3:takeover:${baseid || `${x},${y}`}`;
  if ((await redis.set(lock, `abandon:${user.userid}`, "EX", "20", "NX")) !== "OK") throw mr3Refusal("That place is being taken right now. Try again in a moment.");
  try {
    const type = Number(record.base_type);
    const level = Number(save?.level) || 0;
    if (type === EnumYardType.RESOURCE) {
      const taken = save?.takeoverDate ? new Date(save.takeoverDate as unknown as string).getTime() : 0;
      await mr3SettleLoser(user.userid, level, taken > 0 ? Math.floor(taken / 1000) : 0).catch((e) => logger.error(`MR3 abandon settle: ${e}`));
    }
    try {
      const id = await logPlayerAction(user.userid, user.username, "mr3-abandon", { world: worldid, place: [x, y, type, level] });
      if (id && baseid) {
        await em
          .getConnection()
          .execute(`INSERT INTO bym.player_log_save (log_id, baseid, row) SELECT ?, s.baseid, to_jsonb(s) FROM bym.save s WHERE s.baseid = ? AND s.saveuserid = ?`, [id, baseid, user.userid]);
      }
    } catch (err) {
      logger.error(`MR3 abandon log for ${user.userid}: ${err}`);
    }
    if (baseid) await em.nativeDelete(Save, { baseid, saveuserid: user.userid });
    await em.nativeDelete(WorldMapCell, { cellid: record.cellid });
    logger.info(`MR3: ${user.userid} let go of ${x},${y} (${worldid})`);
    try {
      const { mr3MinimapForget } = await import("../../../controllers/maproom/v3/ioMr3.js");
      mr3MinimapForget();
    } catch {
      // (the minimap catches up within 5 minutes)
    }
    return { type, level };
  } finally {
    if ((await redis.get(lock).catch(() => null)) === `abandon:${user.userid}`) await redis.del(lock).catch(() => 0);
  }
};
