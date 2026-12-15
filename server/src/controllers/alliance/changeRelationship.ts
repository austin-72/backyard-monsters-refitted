import { Status } from "../../enums/StatusCodes.js";
import { Alliance } from "../../database/models/alliance.model.js";
import { User } from "../../database/models/user.model.js";
import { postgres } from "../../server.js";
import { ChangeRelationshipSchema } from "../../schemas/AllianceSchemas.js";
import { requireAlliancePerm } from "../../services/alliance/ioOfficerPerms.js";
import { setAllianceRelationship } from "../../services/alliance/relationships.js";
import { cannotChangeRelationshipErr } from "../../errors/errors.js";
import type { KoaController } from "../../utils/KoaController.js";
import { atWarWith } from "../../services/alliance/war.js";
import { ClientSafeError } from "../../middleware/clientSafeError.js";
import { questBump } from "../../services/quests/questProgress.js";

/**
 * Flags another alliance as Foe, Neutral or Ally, from the Browse tab.
 *
 * The flag is one-directional and private: it changes only how the leader's own
 * alliance sees the target, and the target is never told. It is advisory - the
 * client warns before attacking an ally rather than preventing it - so nothing
 * here restricts what either alliance may do.
 *
 * Inferno-only (QoL #176): the target is told, by a line in its own feed (services/alliance/relationships.ts), and
 * sees the flag in Browse (searchalliances' `their_stance`). (QoL #174): an officer may set it too, when the leader
 * allows it (services/alliance/ioOfficerPerms.ts).
 *
 * @param {Context} ctx - Koa context.
 */
export const changeRelationship: KoaController = async (ctx) => {
  const user: User = ctx.authUser;
  const { target_alliance_id, relationship } = ChangeRelationshipSchema.parse(ctx.request.body);

  // (Inferno-only, QoL #174: the leader, or an officer the leader lets set them)
  const alliance = await requireAlliancePerm(user, "relations");

  if (target_alliance_id === alliance.id) throw cannotChangeRelationshipErr();

  const target = await postgres.em.findOne(Alliance, { id: target_alliance_id });
  if (!target) throw cannotChangeRelationshipErr();

  const mapVersionMismatch = target.map_version !== alliance.map_version;

  // (Inferno-only, 15 December: two alliances at war (Blood Oath) stay Foes until it ends: services/alliance/war.ts)
  if (await atWarWith(alliance.id, target.id)) {
    throw new ClientSafeError({ message: `Your alliance is at war with ${target.name}: the flag stays Foe until the war is over.`, status: Status.CONFLICT, data: {}, isClientFriendly: true });
  }
  
  if (mapVersionMismatch) throw cannotChangeRelationshipErr();

  await setAllianceRelationship(user, alliance, target, relationship);
  void questBump(user.userid, "relation");

  ctx.status = Status.OK;
  ctx.body = { error: 0 };
};
