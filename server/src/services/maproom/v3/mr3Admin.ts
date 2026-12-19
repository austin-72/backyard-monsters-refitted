import { postgres, redis } from "../../../server.js";
import { WorldMapCell } from "../../../database/models/worldmapcell.model.js";
import { Save } from "../../../database/models/save.model.js";
import { User } from "../../../database/models/user.model.js";
import { MapRoomVersion } from "../../../enums/MapRoom.js";
import { EnumYardType } from "../../../enums/EnumYardType.js";
import { BaseType } from "../../../enums/Base.js";
import { isAttackActive, isWildAttackActive } from "../../base/isAttackActive.js";
import { isDeadCell } from "./generateCells.js";
import { mr3WildDownAt, mr3WildGen, mr3WildTribe } from "./mr3Wild.js";
import { placeDamage, repairsDoneBy } from "./mr3Repair.js";
import { calculateStructureLevel } from "./calculateStructureLevel.js";
import { mr3AttackingKey } from "./ioMr3.js";
import { getCurrentDateTime } from "../../../utils/getCurrentDateTime.js";
import { logger } from "../../../utils/logger.js";

/**
 * Inferno-only (19 December, the pre-launch list's #29, "do"): the admin panel's look at a Map Room 3 cell and its two
 * fixes, as Map Room 2's `cell` and `resetTribes` (adminApi.ts mr3Cell, mr3FixCell). Until now an MR3 support question
 * ("this place is stuck, broken or won't take") needed raw SQL.
 */

const KIND: Record<number, string> = {
  [EnumYardType.OUTPOST]: "tribe yard",
  [EnumYardType.PLAYER]: "home",
  [EnumYardType.RESOURCE]: "resource outpost",
  [EnumYardType.STRONGHOLD]: "stronghold",
  [EnumYardType.FORTIFICATION]: "defender",
};

const iso = (epochSeconds: number) => (epochSeconds > 0 ? new Date(epochSeconds * 1000).toISOString() : null);

/** Everything known about a Map Room 3 cell, for the panel. */
export const mr3CellFacts = async (worldid: string, x: number, y: number) => {
  const em = postgres.em.fork();
  const gen = mr3WildGen(worldid, x, y);
  const tribe = mr3WildTribe(worldid, x, y);
  const record = await em.findOne(WorldMapCell, { world: worldid, x, y, map_version: MapRoomVersion.V3 });
  const holder = record?.uid ? await em.findOne(User, { userid: record.uid }, { fields: ["userid", "username", "alliance_id"] as never }) : null;
  const save = record?.baseid ? await em.findOne(Save, { baseid: record.baseid }, { orderBy: { basesaveid: "asc" } }) : null;
  const now = getCurrentDateTime();
  const type = Number(record?.base_type ?? gen?.type ?? 0);
  const down = mr3WildDownAt(worldid, x, y);
  const attacking = record?.baseid ? await redis.get(mr3AttackingKey(String(record.baseid))).catch(() => null) : null;
  return {
    world: worldid,
    x,
    y,
    generated: {
      kind: gen?.type !== undefined ? (KIND[Number(gen.type)] ?? String(gen.type)) : "empty ground",
      level: Number(gen?.level) || (gen?.type ? calculateStructureLevel(x, y, Number(gen.type) as EnumYardType) : 0),
      tribe: tribe.moloch ? "Moloch" : tribe.name,
      dead: isDeadCell(gen) ? (gen?.wall ? "spire" : "lava") : null,
    },
    stored: record
      ? {
          kind: KIND[type] ?? String(type),
          baseid: record.baseid,
          holder: holder ? { id: holder.userid, username: holder.username, alliance: holder.alliance_id ?? null } : null,
          destroyed: record.destroyed_at ? new Date(record.destroyed_at).toISOString() : null,
        }
      : null,
    yard: save
      ? {
          level: save.level,
          type: save.type,
          damage: placeDamage(save),
          protectedUntil: iso(Number(save.protected) > now ? Number(save.protected) : 0),
          attackUnderWay: save.type === BaseType.TRIBE ? isWildAttackActive(save) : isAttackActive(save),
          attackingNow: attacking ? Number(attacking) : null,
          repairsDone: iso(repairsDoneBy(save)),
          lastSaved: iso(Number(save.savetime) || 0),
          created: iso(Number(save.createtime) || 0),
        }
      : null,
    wild: down ? { wrecked: down.toISOString(), movesAt: new Date(down.getTime() + 12 * 3600 * 1000).toISOString() } : null,
  };
};

/**
 * "reset": a wild place's or tribe yard's stored yard deleted, so the next look or attack makes it whole and fresh
 * (as Map Room 2's resetTribes for one cell); a player's place is refused (release it first). "release": a player's
 * place let go to the wild (its cell and yard removed, as Relocate does for every place). Both refused while the place
 * is being attacked. What was done, in words.
 */
export const mr3FixCell = async (worldid: string, x: number, y: number, how: "reset" | "release"): Promise<string> => {
  const em = postgres.em.fork();
  const record = await em.findOne(WorldMapCell, { world: worldid, x, y, map_version: MapRoomVersion.V3 });
  if (!record) throw new Error("Nothing is stored on that cell: it is the map's own already.");
  const baseid = record.baseid ? String(record.baseid) : "";
  const save = baseid ? await em.findOne(Save, { baseid }, { orderBy: { basesaveid: "asc" } }) : null;
  const busy = save ? (save.type === BaseType.TRIBE ? isWildAttackActive(save) : isAttackActive(save)) : false;
  const attacking = baseid ? await redis.get(mr3AttackingKey(baseid)).catch(() => null) : null;
  if (busy || attacking) throw new Error("A player is attacking that place right now. Try again in a few minutes.");
  if (record.base_type === EnumYardType.PLAYER) throw new Error("That is a player's home: move it from their card instead.");
  // (the same lock a takeover takes, so neither runs over the other)
  const lock = `mr3:takeover:${baseid || `${x},${y}`}`;
  if ((await redis.set(lock, "admin", "EX", "20", "NX")) !== "OK") throw new Error("That place is being taken right now. Try again in a moment.");
  try {
    if (how === "reset") {
      if (Number(record.uid) > 0) throw new Error("A player holds that place: release it first.");
      if (baseid) await em.nativeDelete(Save, { baseid, type: BaseType.TRIBE });
      await em.nativeDelete(WorldMapCell, { cellid: record.cellid });
      logger.info(`MR3 admin: reset the stored wild yard at ${x},${y} (${worldid})`);
      return `the stored wild yard at ${x},${y} reset`;
    }
    if (!(Number(record.uid) > 0)) throw new Error("No player holds that place.");
    const uid = Number(record.uid);
    if (baseid) await em.nativeDelete(Save, { baseid, userid: uid });
    await em.nativeDelete(WorldMapCell, { cellid: record.cellid });
    logger.info(`MR3 admin: released ${x},${y} (${worldid}) from ${uid}`);
    try {
      const { mr3MinimapForget } = await import("../../../controllers/maproom/v3/ioMr3.js");
      mr3MinimapForget();
    } catch {
      // (the minimap catches up within 5 minutes)
    }
    return `${x},${y} released from player ${uid}`;
  } finally {
    if ((await redis.get(lock).catch(() => null)) === "admin") await redis.del(lock).catch(() => 0);
  }
};
