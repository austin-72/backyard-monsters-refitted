import { Status } from "../../../enums/StatusCodes.js";
import { User } from "../../../database/models/user.model.js";
import { BASE_URL, PORT, postgres } from "../../../server.js";
import { infernoOnlyConfig } from "../../../config/InfernoOnlyConfig.js";
import { moveMr3Home } from "../../../services/maproom/v3/ioMr3.js";
import type { KoaController } from "../../../utils/KoaController.js";
import { joinNewWorldMap } from "../../../services/maproom/v3/joinNewWorldMap.js";

export const relocate: KoaController = async (ctx) => {
  const user: User = ctx.authUser;
  await postgres.em.populate(user, ["save"]);

  // Inferno-only: only the Map Room 3 home moves (once a day; services/maproom/v3/ioMr3.ts), never the yard or its world
  if (infernoOnlyConfig.enabled) {
    const home = await moveMr3Home(user, user.save!);
    ctx.status = Status.OK;
    ctx.body = { error: 0, home: [home.x, home.y], released: (home as unknown as { ioReleased?: number }).ioReleased ?? 0, mapheaderurl: "" };
    return;
  }

  await joinNewWorldMap(user, user.save!);

  ctx.status = Status.OK;
  ctx.body = {
    error: 0,
    mapheaderurl: `${BASE_URL}:${PORT}/api/bm/getnewmap`,
  };
};
