import { postgres } from "../../server.js";

/** An alliance's place among the others by empire value: its members, its value, its rank in its world and on its map. */
export interface Standing {
  members: number;
  empire: number;
  worldRank: number;
  globalRank: number;
}

/**
 * Inferno-only (22 December): every alliance's standing by empire value, the numbers of the bym.alliance_stats view
 * (alliancestats.view.ts), whose empire points and their ranks nothing of the Inferno's shows. The view looks each
 * member's yards up one by one, by index, for every alliance there is (12,000 pages read to show one window); here the
 * yards are added up by player in one pass (3,800).
 */
export const allianceStandings = async (): Promise<Map<number, Standing>> => {
  // (outside any transaction of the caller's: a failed query there would end it)
  const rows = (await postgres.em.getConnection().execute(
    `SELECT a.id, count(u.userid)::int AS members, coalesce(sum(h.value), 0)::bigint AS empire,
            rank() OVER (PARTITION BY a.world_id ORDER BY coalesce(sum(h.value), 0)::bigint DESC)::int AS world_rank,
            rank() OVER (PARTITION BY a.map_version ORDER BY coalesce(sum(h.value), 0)::bigint DESC)::int AS global_rank
       FROM bym.alliance a
       LEFT JOIN bym."user" u ON u.alliance_id = a.id
       LEFT JOIN (
         SELECT c.uid, c.map_version, sum(s.empirevalue::numeric) AS value
           FROM bym.world_map_cell c JOIN bym.save s ON s.cell_cellid = c.cellid
          WHERE c.uid IN (SELECT userid FROM bym."user" WHERE alliance_id IS NOT NULL) AND c.destroyed_at IS NULL AND c.base_type >= 2
          GROUP BY c.uid, c.map_version
       ) h ON h.uid = u.userid AND h.map_version = a.map_version
      GROUP BY a.id`,
    [],
    "all"
  )) as { id: number; members: number; empire: string; world_rank: number; global_rank: number }[];
  return new Map(rows.map((r) => [Number(r.id), { members: r.members, empire: Number(r.empire), worldRank: r.world_rank, globalRank: r.global_rank }]));
};
