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
import { tagOf } from "../../alliance/allianceTag.js";
import { runningWarOf } from "../../alliance/war.js";
import { WAR_RULES } from "../../../config/AllianceConfig.js";
import { onlineNow } from "../../user/presence.js";
import { findRelationships } from "../../alliance/relationships.js";
import { AllianceStance } from "../../../enums/Alliance.js";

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
  const list = row.neighbors ?? [];
  // (the yards' damage as an attack would begin, read before updateNeighbourData clears run-out protection)
  const before = await startDamages(list.map((n) => Number(n.userid)));
  const bases = await updateNeighbourData(list, BaseType.MAIN, user.userid, true);
  return ioMr1Details(user, bases, before);
};

/** Each player's main yard's damage (%) as an attack on it would begin now (createAttackLog's startDamage). */
const startDamages = async (userIds: number[]): Promise<Map<number, number>> => {
  const out = new Map<number, number>();
  if (!userIds.length) return out;
  const now = Math.floor(Date.now() / 1000);
  const rows = await postgres.em.getConnection().execute<{ saveuserid: number; damage: number | null; protected: number | null }[]>(
    `SELECT saveuserid, damage, protected FROM bym.save WHERE type = 'main' AND saveuserid IN (${userIds.map(() => "?").join(",")})`,
    userIds
  );
  for (const r of rows) {
    const expired = Number(r.protected) > 0 && Number(r.protected) <= now;
    out.set(Number(r.saveuserid), expired ? 0 : Math.max(0, Math.min(100, Math.round(Number(r.damage) || 0))));
  }
  return out;
};

/**
 * Inferno-only (15 December, the user's picks for a better Map Room 1): what each listed player's pin and row show
 * besides the old fields.
 * - io_aid, io_tag, io_aimg, io_crest: their alliance (none: io_aid 0), its tag and its emblem.
 * - io_rel: how the viewer stands with them, in the game's IoMapUi order (1 your alliance, 2 Friendly, 3 Hostile,
 *   4 other alliances, 5 no alliance), from the viewer's alliance's flags as Map Room 2 colours them (the game's own
 *   copy of the flags isn't loaded until Map Room 2 has been opened).
 * - io_war: in the viewer's Blood Oath war, a yard of the rival's: the points a 90% attack on it scores now (5 for a
 *   main yard; 0 when it is already 90% or more wrecked). Absent otherwise.
 * - io_online: online now as others see them (not those appearing offline).
 * - attacksto / attacksfrom (the Battles column): every attack between the two in the attack log, any yard, any map.
 */
export const ioMr1Details = async (user: User, bases: NeighbourData[], before: Map<number, number>): Promise<NeighbourData[]> => {
  if (!bases.length) return bases;
  const ids = bases.map((b) => Number(b.userid));
  const marks = ids.map(() => "?").join(",");
  const [rows, war, online, fought] = await Promise.all([
    postgres.em.getConnection().execute<{ userid: number; id: number | null; name: string | null; tag: string | null; image: number | null; crest: string | null }[]>(
      `SELECT u.userid, a.id, a.name, a.tag, a.image, a.crest FROM bym."user" u LEFT JOIN bym.alliance a ON a.id = u.alliance_id
        WHERE u.userid IN (${ids.map(() => "?").join(",")})`,
      ids
    ),
    runningWarOf(user.alliance_id).catch(() => null),
    onlineNow(),
    // (16 December evening, admintester's #115: "previous battles are not being counted correctly for anything prior
    // to MR1": the list's own counts start with Map Room 1's attacks (registerAttacker); every attack between the two
    // players, on any yard of theirs from any map, is in the attack log)
    postgres.em.getConnection().execute<{ a: number; d: number; n: string | number }[]>(
      `SELECT attacker_userid AS a, defender_userid AS d, count(*) AS n FROM bym.attack_logs
        WHERE (attacker_userid = ? AND defender_userid IN (${marks})) OR (defender_userid = ? AND attacker_userid IN (${marks}))
        GROUP BY 1, 2`,
      [user.userid, ...ids, user.userid, ...ids]
    ).catch(() => [] as { a: number; d: number; n: string | number }[]),
  ]);
  const to = new Map<number, number>();
  const from = new Map<number, number>();
  for (const f of fought) {
    if (Number(f.a) === Number(user.userid)) to.set(Number(f.d), Number(f.n) || 0);
    else from.set(Number(f.a), Number(f.n) || 0);
  }
  const byUser = new Map(rows.map((r) => [Number(r.userid), r]));
  const mine = user.alliance_id ? Number(user.alliance_id) : 0;
  const stances = await findRelationships(mine || null, [...new Set(rows.map((r) => Number(r.id) || 0).filter((id) => id > 0 && id !== mine))]);
  const relOf = (aid: number): number => {
    if (!aid) return 5;
    if (!mine) return 4;
    if (aid === mine) return 1;
    const st = stances.get(aid);
    return st === AllianceStance.FRIENDLY ? 2 : st === AllianceStance.HOSTILE ? 3 : 4;
  };
  const rival = war ? (war.a_id === user.alliance_id ? war.b_id : war.a_id) : 0;
  return bases.map((b) => {
    const a = byUser.get(Number(b.userid));
    const aid = a?.id ? Number(a.id) : 0;
    const out: NeighbourData = {
      ...b,
      io_aid: aid,
      io_tag: aid ? tagOf({ name: String(a?.name ?? ""), tag: a?.tag }) : "",
      io_aimg: aid ? Number(a?.image) || 1 : 0,
      io_crest: aid ? (a?.crest ?? null) : null,
      io_rel: relOf(aid),
      io_online: online.has(Number(b.userid)) ? 1 : 0,
      attacksto: Math.max(Number(b.attacksto) || 0, to.get(Number(b.userid)) ?? 0),
      attacksfrom: Math.max(Number(b.attacksfrom) || 0, from.get(Number(b.userid)) ?? 0),
    };
    if (rival && aid === rival) out.io_war = (before.get(Number(b.userid)) ?? 0) >= WAR_RULES.destroyed ? 0 : WAR_RULES.main;
    return out;
  });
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
