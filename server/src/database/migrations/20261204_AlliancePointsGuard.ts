import { Migration } from "@mikro-orm/migrations";

/**
 * Inferno-only (3 December, night, the user's: "I was testing the debug menu on the game and I broke alliances for
 * everyone (wont load)"). A save's `points` (text) of 5.0000000070000807e+45, from the base game's debug menu, made
 * bym.alliance_stats's sum overflow its bigint: every alliance page reads the view, and its ranks need every
 * alliance, so all of them failed ("bigint out of range"). A member's points or yard value counts here only when it
 * is a plain number of at most 15 digits (the most a player had, 3 December: 3.1 trillion); saves keep the old
 * value for anything else (baseSave.ts, saneScore).
 *
 * The same columns as 20261007_AllianceEmpireValue; kept in step with database/models/alliancestats.view.ts.
 */
const VIEW = `
  SELECT
    alliance_id,
    member_count,
    empire_points,
    rank() over (PARTITION BY world_id    ORDER BY empire_points DESC)::int AS world_rank,
    rank() over (PARTITION BY map_version ORDER BY empire_points DESC)::int AS global_rank,
    empire_value,
    rank() over (PARTITION BY world_id    ORDER BY empire_value DESC)::int AS value_world_rank,
    rank() over (PARTITION BY map_version ORDER BY empire_value DESC)::int AS value_global_rank
  FROM (
    SELECT
      a.id AS alliance_id,
      a.world_id,
      a.map_version,
      count(u.userid)::int AS member_count,
      coalesce(sum(
        CASE WHEN s.points ~ '^[0-9]{1,15}(\\.[0-9]+)?$' THEN s.points::numeric ELSE 0 END +
        CASE WHEN s.basevalue ~ '^[0-9]{1,15}(\\.[0-9]+)?$' THEN s.basevalue::numeric ELSE 0 END), 0)::bigint AS empire_points,
      coalesce(sum(v.value), 0)::bigint AS empire_value
    FROM bym.alliance a
    LEFT JOIN bym."user" u ON u.alliance_id = a.id
    LEFT JOIN bym.save s ON u.save_basesaveid = s.basesaveid AND s.type = 'main'
    LEFT JOIN LATERAL (
      SELECT sum(cs.empirevalue::numeric) AS value
        FROM bym.world_map_cell c
        JOIN bym.save cs ON cs.cell_cellid = c.cellid
       WHERE c.uid = u.userid AND c.map_version = a.map_version AND c.destroyed_at IS NULL AND c.base_type >= 2
    ) v ON true
    GROUP BY a.id, a.world_id, a.map_version
  ) totals
`;

const OLD_VIEW = `
  SELECT
    alliance_id,
    member_count,
    empire_points,
    rank() over (PARTITION BY world_id    ORDER BY empire_points DESC)::int AS world_rank,
    rank() over (PARTITION BY map_version ORDER BY empire_points DESC)::int AS global_rank,
    empire_value,
    rank() over (PARTITION BY world_id    ORDER BY empire_value DESC)::int AS value_world_rank,
    rank() over (PARTITION BY map_version ORDER BY empire_value DESC)::int AS value_global_rank
  FROM (
    SELECT
      a.id AS alliance_id,
      a.world_id,
      a.map_version,
      count(u.userid)::int AS member_count,
      coalesce(sum(s.points::numeric + s.basevalue::numeric), 0)::bigint AS empire_points,
      coalesce(sum(v.value), 0)::bigint AS empire_value
    FROM bym.alliance a
    LEFT JOIN bym."user" u ON u.alliance_id = a.id
    LEFT JOIN bym.save s ON u.save_basesaveid = s.basesaveid AND s.type = 'main'
    LEFT JOIN LATERAL (
      SELECT sum(cs.empirevalue::numeric) AS value
        FROM bym.world_map_cell c
        JOIN bym.save cs ON cs.cell_cellid = c.cellid
       WHERE c.uid = u.userid AND c.map_version = a.map_version AND c.destroyed_at IS NULL AND c.base_type >= 2
    ) v ON true
    GROUP BY a.id, a.world_id, a.map_version
  ) totals
`;

export class AlliancePointsGuard extends Migration {
  async up(): Promise<void> {
    await this.execute(`CREATE OR REPLACE VIEW bym.alliance_stats AS ${VIEW}`);
  }

  async down(): Promise<void> {
    await this.execute(`CREATE OR REPLACE VIEW bym.alliance_stats AS ${OLD_VIEW}`);
  }
}
