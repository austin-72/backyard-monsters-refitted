import { BaseType } from "../../enums/Base.js";
import { EnumYardType } from "../../enums/EnumYardType.js";
import { MapRoomVersion } from "../../enums/MapRoom.js";
import { postgres } from "../../server.js";
import { logger } from "../../utils/logger.js";

/**
 * Inferno-only (22 December): what the per-player flags are made of (playerFlags.ts), read in one go. Every base load and
 * every half-minute poll of every player asked for these one after another, 15 small queries (the winter event's
 * progress three times): each costs the server's one thread and the database more than what it reads. Handed to the
 * same functions that read them by themselves everywhere else (`facts`); never kept past the request.
 */
export interface PlayerFacts {
  io_dave: unknown;
  hfo: unknown;
  fmi: unknown;
  gauntlet: unknown;
  io_trophies: unknown;
  io_tot: unknown;
  username: string | null;
  admin_role: string | null;
  chat_mod: boolean | null;
  /** The quest book's battles won. */
  wins: string | null;
  /** Friends who joined through the player's link: all, paid, not decided yet. */
  joined: number;
  paid: number;
  waiting: number;
  /** Outposts held on Map Room 2, and Map Room 3's strongholds, resource outposts and defenders. */
  outposts: number;
  mr3_s: number;
  mr3_r: number;
  mr3_d: number;
  /** The main yard's points and value (null: no main yard). */
  points: string | null;
  basevalue: string | null;
}

/** The player's, or null when they could not be read (a column missing on an install not migrated): each function then asks by itself. */
export const readPlayerFacts = async (userid: number): Promise<PlayerFacts | null> => {
  try {
    const rows = (await postgres.em.getConnection().execute(
      `SELECT u.io_dave, u.hfo, u.fmi, u.gauntlet, u.io_trophies, u.io_tot, u.username, u.admin_role, u.chat_mod,
              (SELECT q.counters->>'attack_win' FROM bym.quest_progress q WHERE q.userid = u.userid) AS wins,
              r.joined, r.paid, r.waiting, c.mr3_s, c.mr3_r, c.mr3_d, m.points, m.basevalue,
              (SELECT count(*)::int FROM bym.save o WHERE o.saveuserid = u.userid AND o.type = ? AND coalesce(o.mapversion, 2) <> 3) AS outposts
         FROM bym."user" u
         LEFT JOIN LATERAL (SELECT s.points, s.basevalue FROM bym.save s WHERE s.userid = u.userid AND s.type = ? LIMIT 1) m ON true
        CROSS JOIN LATERAL (
          SELECT count(*)::int AS joined, count(*) FILTER (WHERE f.referral_result = 'paid')::int AS paid,
                 count(*) FILTER (WHERE f.referral_result IS NULL AND NOT coalesce(f.referral_credited, false))::int AS waiting
            FROM bym."user" f WHERE f.referred_by = u.userid) r
        CROSS JOIN LATERAL (
          SELECT count(*) FILTER (WHERE w.base_type = ?)::int AS mr3_s, count(*) FILTER (WHERE w.base_type = ?)::int AS mr3_r,
                 count(*) FILTER (WHERE w.base_type = ?)::int AS mr3_d
            FROM bym.world_map_cell w WHERE w.uid = u.userid AND w.map_version = ?) c
        WHERE u.userid = ?`,
      [BaseType.OUTPOST, BaseType.MAIN, EnumYardType.STRONGHOLD, EnumYardType.RESOURCE, EnumYardType.FORTIFICATION, MapRoomVersion.V3, userid],
      "all"
    )) as PlayerFacts[];
    return rows[0] ?? null;
  } catch (err) {
    logger.warn(`Player flags: not read in one go for ${userid}: ${err}`);
    return null;
  }
};

/**
 * What a yard's load says of its owner, whoever loads it: their looks, their Store extras, contracts, chosen ground, the
 * shield of their alliance (services/yard/dave.ts, shop/ioShop.ts, devil/devilContract.ts, yard/terrain.ts,
 * alliance/allianceCrest.ts): one read, for 9 of the same two rows. As PlayerFacts: null, and each asks by itself.
 */
export interface OwnerFacts {
  userid: number;
  io_dave: unknown;
  io_shop: unknown;
  io_devil: unknown;
  /** Their main yard's ground and Strongbox. */
  io_terrain: string | null;
  lockerdata: unknown;
  alliance: number | null;
  image: number | null;
  crest: string | null;
}

export const readOwnerFacts = async (userid: number): Promise<OwnerFacts | null> => {
  if (!(userid > 0)) return null;
  try {
    const rows = (await postgres.em.getConnection().execute(
      `SELECT u.userid, u.io_dave, u.io_shop, u.io_devil, m.io_terrain, m.lockerdata, a.id AS alliance, a.image, a.crest
         FROM bym."user" u
         LEFT JOIN LATERAL (SELECT s.io_terrain, s.lockerdata FROM bym.save s WHERE s.userid = u.userid AND s.type = ? LIMIT 1) m ON true
         LEFT JOIN bym.alliance a ON a.id = u.alliance_id
        WHERE u.userid = ?`,
      [BaseType.MAIN, userid],
      "all"
    )) as OwnerFacts[];
    return rows[0] ?? null;
  } catch (err) {
    logger.warn(`A yard's owner: not read in one go for ${userid}: ${err}`);
    return null;
  }
};
