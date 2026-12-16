import { z } from "zod";
import type { KoaController } from "../../../utils/KoaController.js";
import { User } from "../../../database/models/user.model.js";
import { postgres } from "../../../server.js";
import { Status } from "../../../enums/StatusCodes.js";
import { MapRoom3 } from "../../../enums/MapRoom.js";
import { mr3AttackPrice, mr3Bookmarks, mr3Home, mr3MoveWait, mr3Public, mr3Refusal, saveMr3Bookmarks } from "../../../services/maproom/v3/ioMr3.js";

/**
 * Inferno-only Map Room 3 (services/maproom/v3/ioMr3.ts): what the game needs before it draws the map, in place of the
 * original's map header (bm/getnewmap, which answered only for players who had moved to Map Room 3): the map's size,
 * the home (made now if this is the first time), how long before it may move, and whether it is open to everyone.
 */
export const ioMr3Header: KoaController = async (ctx) => {
  const user: User = ctx.authUser;
  await postgres.em.populate(user, ["save"]);
  if (!user.save) throw mr3Refusal("No main yard.");
  const home = await mr3Home(user, user.save);
  ctx.status = Status.OK;
  ctx.body = {
    error: 0,
    width: MapRoom3.WIDTH,
    height: MapRoom3.HEIGHT,
    home: [home.x, home.y],
    movewait: await mr3MoveWait(user.userid),
    public: (await mr3Public()) ? 1 : 0,
    io_bookmarks: await mr3Bookmarks(user.userid),
    // (for places shared in chat: their world's short tag, as Map Room 2's: IoMapShare.Token3)
    world: user.save.worldid ?? "",
  };
};

/** Map Room 3's bookmarks saved (services/maproom/v3/ioMr3.ts: apart from Map Room 2's). */
export const ioMr3BookmarksCtl: KoaController = async (ctx) => {
  const user: User = ctx.authUser;
  await saveMr3Bookmarks(user.userid, String((ctx.request.body as any)?.bookmarks ?? ""));
  ctx.status = Status.OK;
  ctx.body = { error: 0 };
};

const PriceSchema = z.object({ x: z.coerce.number().int().min(0).max(1000), y: z.coerce.number().int().min(0).max(1000) });

/**
 * What an attack on a cell costs from where the player is (the server's own price, the one the attack is charged:
 * baseModeAttack), for the game's question before an attack out of reach.
 */
export const ioMr3PriceCtl: KoaController = async (ctx) => {
  const { x, y } = PriceSchema.parse(ctx.request.body);
  const user: User = ctx.authUser;
  await postgres.em.populate(user, ["save"]);
  if (!user.save) throw mr3Refusal("No main yard.");
  const price = await mr3AttackPrice(user, user.save, x, y);
  ctx.status = Status.OK;
  ctx.body = { error: 0, past: price.past, each: price.each, shiny: price.shiny };
};
