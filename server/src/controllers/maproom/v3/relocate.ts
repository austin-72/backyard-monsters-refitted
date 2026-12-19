import { z } from "zod";
import { Status } from "../../../enums/StatusCodes.js";
import { User } from "../../../database/models/user.model.js";
import { BASE_URL, PORT, postgres } from "../../../server.js";
import { infernoOnlyConfig } from "../../../config/InfernoOnlyConfig.js";
import { MR3_MOVE_NEAR_OWN_PRICE, findMr3Home, moveMr3Home, mr3MoveWait, mr3Refusal } from "../../../services/maproom/v3/ioMr3.js";
import type { KoaController } from "../../../utils/KoaController.js";
import { joinNewWorldMap } from "../../../services/maproom/v3/joinNewWorldMap.js";
import { WorldMapCell } from "../../../database/models/worldmapcell.model.js";
import { MapRoomVersion } from "../../../enums/MapRoom.js";
import { EnumYardType } from "../../../enums/EnumYardType.js";
import { logger } from "../../../utils/logger.js";

const RelocateSchema = z.object({
  // (19 December: "new" somewhere new (Relocate, as before); "ally" next to an alliance member (#28); "own" next to one
  // of the player's own places, keeping everything, for 30M of each resource (#32))
  mode: z.enum(["new", "ally", "own"]).optional().default("new"),
  uid: z.coerce.number().int().optional().default(0),
  x: z.coerce.number().int().min(0).max(1000).optional(),
  y: z.coerce.number().int().min(0).max(1000).optional(),
});

/** The player's alliance members with a Map Room 3 home on their world: [userid, name, x, y]. */
const allianceHomes = async (user: User): Promise<{ uid: number; n: string; x: number; y: number }[]> => {
  const aid = Number(user.alliance_id) || 0;
  const worldid = user.save?.worldid;
  if (!(aid > 0) || !worldid) return [];
  const rows = await postgres.em.getConnection().execute<{ userid: number; username: string; x: number; y: number }[]>(
    `SELECT u.userid, u.username, h.x, h.y FROM bym.world_map_cell h JOIN bym."user" u ON u.userid = h.uid
      WHERE h.world_id = ? AND h.map_version = ? AND h.base_type = ? AND u.alliance_id = ? AND u.userid <> ? AND h.destroyed_at IS NULL
      ORDER BY lower(u.username) LIMIT 60`,
    [worldid, MapRoomVersion.V3, EnumYardType.PLAYER, aid, user.userid],
  );
  return rows.map((r) => ({ uid: r.userid, n: r.username, x: r.x, y: r.y }));
};

export const relocate: KoaController = async (ctx) => {
  const user: User = ctx.authUser;
  await postgres.em.populate(user, ["save"]);

  // Inferno-only: only the Map Room 3 home moves (once a minute; services/maproom/v3/ioMr3.ts), never the yard or its world
  if (infernoOnlyConfig.enabled) {
    const { mode, uid, x, y } = RelocateSchema.parse({ ...((ctx.request.query as object) ?? {}), ...((ctx.request.body as object) ?? {}) });
    const save = user.save!;
    let home: WorldMapCell;
    let paid = 0;
    if (mode === "ally") {
      // (#28: next to an alliance member's home, as Map Room 2's invite to move near them; still Relocate's rules: every
      // place held goes back to the wild)
      const mate = (await allianceHomes(user)).find((m) => m.uid === uid);
      if (!mate) throw mr3Refusal("That player isn't in your alliance on Map Room 3 any more.");
      home = await moveMr3Home(user, save, false, { near: { x: mate.x, y: mate.y, maxR: 20 } });
    } else if (mode === "own") {
      // (#32, the user's "move near not on, 30m each resource": next to one of the player's own resource outposts or
      // strongholds, every place kept, for 30M of each resource)
      if (x === undefined || y === undefined) throw mr3Refusal("Which of your places?");
      const place = await postgres.em.findOne(WorldMapCell, {
        uid: user.userid,
        world: save.worldid!,
        map_version: MapRoomVersion.V3,
        x,
        y,
        base_type: { $in: [EnumYardType.RESOURCE, EnumYardType.STRONGHOLD] },
      });
      if (!place) throw mr3Refusal("That place isn't yours.");
      const res = (save.resources ?? {}) as Record<string, number>;
      if (["r1", "r2", "r3", "r4"].some((k) => (Number(res[k]) || 0) < MR3_MOVE_NEAR_OWN_PRICE))
        throw mr3Refusal(`Moving your home costs ${MR3_MOVE_NEAR_OWN_PRICE.toLocaleString("en-US")} of each resource.`);
      home = await moveMr3Home(user, save, false, { near: { x: place.x, y: place.y, maxR: 12 }, keep: true });
      const after = { ...((save.resources ?? {}) as Record<string, number>) };
      for (const k of ["r1", "r2", "r3", "r4"]) after[k] = Math.max(0, (Number(after[k]) || 0) - MR3_MOVE_NEAR_OWN_PRICE);
      save.resources = after as typeof save.resources;
      postgres.em.persist(save);
      await postgres.em.flush();
      paid = MR3_MOVE_NEAR_OWN_PRICE;
      logger.info(`MR3: ${user.userid} moved their home next to their place ${place.x},${place.y} (paid ${paid} each)`);
    } else {
      home = await moveMr3Home(user, save);
    }
    ctx.status = Status.OK;
    ctx.body = { error: 0, home: [home.x, home.y], released: (home as unknown as { ioReleased?: number }).ioReleased ?? 0, paid, mapheaderurl: "" };
    return;
  }

  await joinNewWorldMap(user, user.save!);

  ctx.status = Status.OK;
  ctx.body = {
    error: 0,
    mapheaderurl: `${BASE_URL}:${PORT}/api/bm/getnewmap`,
  };
};

/**
 * Inferno-only (19 December, the pre-launch list's #19, #28 and #32): what a move of the Map Room 3 home would cost,
 * asked before the player chooses: the places held (strongholds, resource outposts, defenders, with their levels), the
 * wait left, the alliance members to move next to, the player's own places to move next to, and that move's price.
 */
export const ioMr3MoveInfoCtl: KoaController = async (ctx) => {
  const user: User = ctx.authUser;
  await postgres.em.populate(user, ["save"]);
  const worldid = user.save?.worldid;
  ctx.status = Status.OK;
  if (!worldid) {
    ctx.body = { error: "Your yard is not on the map yet." };
    return;
  }
  const held = await postgres.em.find(
    WorldMapCell,
    { uid: user.userid, world: worldid, map_version: MapRoomVersion.V3, base_type: { $in: [EnumYardType.RESOURCE, EnumYardType.STRONGHOLD, EnumYardType.FORTIFICATION] } },
    { populate: ["save"], fields: ["x", "y", "base_type", "save.level"] as never },
  );
  const home = await findMr3Home(user.userid, worldid);
  const count = (t: number) => held.filter((c) => c.base_type === t).length;
  const top = (t: number) => Math.max(0, ...held.filter((c) => c.base_type === t).map((c) => Number(c.save?.level) || 0));
  ctx.body = {
    error: 0,
    home: home ? [home.x, home.y] : null,
    s: count(EnumYardType.STRONGHOLD),
    r: count(EnumYardType.RESOURCE),
    d: count(EnumYardType.FORTIFICATION),
    stop: top(EnumYardType.STRONGHOLD),
    rtop: top(EnumYardType.RESOURCE),
    wait: await mr3MoveWait(user.userid),
    mates: await allianceHomes(user),
    own: held
      .filter((c) => c.base_type !== EnumYardType.FORTIFICATION)
      .map((c) => ({ x: c.x, y: c.y, t: c.base_type, l: Number(c.save?.level) || 0 }))
      .sort((a, b) => b.l - a.l),
    price: MR3_MOVE_NEAR_OWN_PRICE,
  };
};
