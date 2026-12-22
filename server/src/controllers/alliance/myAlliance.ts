import { Status } from "../../enums/StatusCodes.js";
import { defaultTag, tagOf } from "../../services/alliance/allianceTag.js";
import { listPins, pinsSeenAt, worldTag } from "../../services/alliance/allianceBoard.js";
import { allianceStandings, type Standing } from "../../services/alliance/allianceStandings.js";
import { getLastSeenVisible as getLastSeen } from "../../services/maproom/getLastSeen.js";
import { readTogether } from "../../utils/readTogether.js";
import { BaseType } from "../../enums/Base.js";
import { MapRoomCell } from "../../enums/MapRoom.js";
import { infernoOnlyConfig } from "../../config/InfernoOnlyConfig.js";
import { User } from "../../database/models/user.model.js";
import { getUserAlliance } from "../../services/alliance/allianceAccess.js";
import { averageLevel, getAllianceDetails } from "../../services/alliance/allianceMember.js";
import type { KoaController } from "../../utils/KoaController.js";
import { AllianceRole } from "../../enums/Alliance.js";
import { IO_REJOIN_SEC } from "../../services/alliance/membership.js";
import { ioSuccession, SUCCESSION_DAYS } from "../../services/alliance/ioSuccession.js";
import { getJoinPolicy } from "../../services/alliance/ioJoinPolicy.js";
import { ioKeptFor } from "../../services/alliance/ioDisbandKeep.js";
import { officerPermsOf } from "../../services/alliance/ioOfficerPerms.js";

/**
 * Returns the authenticated user's alliance for the My Alliance tab, or
 * `alliance: null` when they are unaffiliated.
 *
 * Rank is the alliance's standing across its whole map version by empire points (Inferno: empire value),
 * not within its own world.
 *
 * @param {Context} ctx - Koa context.
 */
export const myAlliance: KoaController = async (ctx) => {
  const user: User = ctx.authUser;
  // (22 December: the Inferno works its standing out by itself, allianceStandings.ts)
  const alliance = await getUserAlliance(user, { withStats: !infernoOnlyConfig.enabled });

  if (!alliance) {
    // (Inferno-only, QoL #502: the alliance they disbanded in the last 14 days, which they can restore)
    const kept = infernoOnlyConfig.enabled ? await ioKeptFor(user.userid).catch(() => null) : null;
    ctx.status = Status.OK;
    ctx.body = { error: 0, alliance: null, ...(kept && { kept }) };
    return;
  }

  let details: { online: number; avgLevel: number };
  let standing: Standing | undefined;

  // Inferno-only (the window's header): the alliance's outposts and empire value on the map, the
  // player's role and world.
  let extra = {};
  if (infernoOnlyConfig.enabled) {
    const seen = await pinsSeenAt(user.userid);
    // (22 December: the window's small reads in one go: utils/readTogether.ts)
    const got = await readTogether({
      members: [`SELECT u.userid, s.type, s.points, s.basevalue FROM bym."user" u LEFT JOIN bym.save s ON s.basesaveid = u.save_basesaveid WHERE u.alliance_id = ?`, [alliance.id]],
      world: [`SELECT worldid FROM bym.save WHERE userid = ? AND type = 'main' LIMIT 1`, [user.userid]],
      // (as holdingsOf counts them, allianceOutposts.ts; its empire value is the standing's)
      outposts: [
        `SELECT count(*) AS n FROM bym.world_map_cell c JOIN bym.save s ON s.cell_cellid = c.cellid
          WHERE c.uid IN (SELECT userid FROM bym."user" WHERE alliance_id = ?) AND c.map_version = 2 AND c.destroyed_at IS NULL AND c.base_type = ?`,
        [alliance.id, MapRoomCell.OUTPOST],
      ],
      unread: [
        `SELECT count(*) AS n FROM bym.alliance_pin WHERE alliance_id = ? AND expires_at > now() AND created_at > to_timestamp(?) AND author_id IS DISTINCT FROM ?`,
        [alliance.id, seen, user.userid],
      ],
      week: [
        `SELECT count(*) FILTER (WHERE kind = 'gained') AS gained, count(*) FILTER (WHERE kind = 'lost') AS lost
           FROM bym.alliance_outpost_event WHERE alliance_id = ? AND created_at > now() - make_interval(days => 7)`,
        [alliance.id],
      ],
      // (QoL #500: when the player joined, for the Leave prompt: kept a day for a return)
      joined: [`SELECT floor(extract(epoch FROM alliance_joined_at)) AS j FROM bym."user" WHERE userid = ?`, [user.userid], "optional"],
    });
    details = {
      online: (await getLastSeen(got.members.map((m) => Number(m.userid)), BaseType.MAIN)).size,
      avgLevel: averageLevel(got.members as { type: string; points: string; basevalue: string }[]),
    };
    standing = (await allianceStandings()).get(alliance.id);
    const worldId = (got.world[0]?.worldid as string | null | undefined) ?? null;
    const outposts = Number(got.outposts[0]?.n ?? 0);
    // (the same total Browse ranks by)
    const empire = standing?.empire ?? 0;
    const pins = await listPins(alliance.id);
    const unread = Number(got.unread[0]?.n ?? 0);
    const [gained, lost] = [Number(got.week[0]?.gained ?? 0), Number(got.week[0]?.lost ?? 0)];
    const week = { gained, lost, net: gained - lost };
    // (QoL #172: to an officer, when the leader hasn't been seen for 14 days: who may take the lead)
    let succession: object | undefined;
    if (user.alliance_role === AllianceRole.OFFICER) {
      const s = await ioSuccession(alliance.id);
      if (s) succession = { leader: s.leaderName, away: s.away, days: SUCCESSION_DAYS, candidate: s.candidateName, can_take: s.candidateId === user.userid };
    }
    extra = {
      outposts,
      empire,
      my_role: user.alliance_role ?? "member",
      // (13 October: the chat tag, and the one the name gives when none is set)
      tag: tagOf(alliance),
      tag_default: defaultTag(alliance.name),
      my_world: worldId,
      world_tag: worldTag(worldId),
      pins_top: pins.slice(0, 2),
      pin_count: pins.length,
      unread_pins: unread,
      week,
      my_joined: Number(got.joined[0]?.j) || 0,
      rejoin_hours: IO_REJOIN_SEC / 3600,
      // (QoL #166: who can join: { mode: "open" | "request" | "invite", min_level })
      join_policy: await getJoinPolicy(alliance.id),
      // (16 October, QoL #174: what the leader lets officers do: { powerups, relations, description })
      officer_perms: officerPermsOf(alliance),
      ...(succession && { succession }),
    };
  } else {
    details = await getAllianceDetails(alliance.id);
  }

  ctx.status = Status.OK;
  ctx.body = {
    error: 0,
    alliance: {
      alliance_id: alliance.id,
      name: alliance.name,
      image: alliance.image,
      crest: alliance.crest ?? null,
      description: alliance.description,
      rank: standing ? standing.globalRank : alliance.stats?.global_rank,
      avg_level: details.avgLevel,
      leader_name: alliance.leader_name,
      number_of_members: standing ? standing.members : alliance.stats?.member_count,
      online_members: details.online,
      ...extra,
    },
  };
};
