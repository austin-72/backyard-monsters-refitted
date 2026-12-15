import { Status } from "../../enums/StatusCodes.js";
import { User } from "../../database/models/user.model.js";
import { ClientSafeError } from "../../middleware/clientSafeError.js";
import { requireAllianceMember } from "../../services/alliance/allianceAccess.js";
import { requireAlliancePerm } from "../../services/alliance/ioOfficerPerms.js";
import { powerupLeaderOnlyErr } from "../../errors/errors.js";
import { collectPrize, warEnabled, warFrames, warState, warTargets } from "../../services/alliance/war.js";
import type { KoaController } from "../../utils/KoaController.js";

/**
 * Inferno-only (15 December, the user's): POST /alliance/war, Blood Oath and Intel Network (services/alliance/war.ts).
 * op = state (the War tab: a member's), targets (the alliances a Blood Oath can be sworn against: whoever may start
 * power-ups), collect (prize: a war chest of the player's), frames (the alliances whose crests wear the war frame).
 */
export const warController: KoaController = async (ctx) => {
  if (!warEnabled()) {
    ctx.status = Status.NOT_FOUND;
    ctx.body = { error: "Not found" };
    return;
  }
  const user: User = ctx.authUser;
  const body = (ctx.request.body ?? {}) as Record<string, unknown>;
  const op = String(body.op ?? (ctx.query as Record<string, unknown>).op ?? "state");
  switch (op) {
    case "state": {
      const alliance = await requireAllianceMember(user);
      ctx.body = { error: 0, ...(await warState(user, alliance)) };
      break;
    }
    case "targets": {
      const alliance = await requireAlliancePerm(user, "powerups", powerupLeaderOnlyErr);
      ctx.body = { error: 0, ...(await warTargets(alliance)) };
      break;
    }
    case "collect": {
      const id = Math.floor(Number(body.prize));
      if (!Number.isFinite(id) || id <= 0) throw new ClientSafeError({ message: "Which war chest?", status: Status.BAD_REQUEST, data: {}, isClientFriendly: true });
      ctx.body = { error: 0, ...(await collectPrize(user, id)) };
      break;
    }
    case "frames":
      ctx.body = { error: 0, frames: await warFrames() };
      break;
    default:
      throw new ClientSafeError({ message: "Unknown war action.", status: Status.BAD_REQUEST, data: {}, isClientFriendly: true });
  }
  ctx.status = Status.OK;
};
