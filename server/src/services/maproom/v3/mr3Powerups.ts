import { AlliancePowerupType } from "../../../enums/Alliance.js";
import { POWERUP_RULES, runTimeOf } from "../../../config/AllianceConfig.js";
import { infernoOnlyConfig } from "../../../config/InfernoOnlyConfig.js";
import { postgres, redis } from "../../../server.js";
import { getCurrentDateTime } from "../../../utils/getCurrentDateTime.js";
import { logger } from "../../../utils/logger.js";

/**
 * Inferno-only (22 December, the user's: "Declare war should also increase range. Harvest moon needs to work. Conquest
 * should discount out of range attacks"): what the alliance's running power-ups do on Map Room 3.
 *  - Declare War: every reach (the main yard's, resource outposts', strongholds') MR3_DECLARE_WAR_REACH cells more, as
 *    Map Room 2's Flingers;
 *  - Conquest: a quarter off everything paid for an attack past reach (the attack itself, strongholds and the Catapult
 *    bought in range), in resources and in Shiny;
 *  - Harvest Moon: resource outposts make a quarter more while it runs (harvestSeconds: what they make is banked later,
 *    so the hours it ran count, not whether it runs at the banking).
 */
export const MR3_DECLARE_WAR_REACH = 2;
export const MR3_CONQUEST = 0.75;
export const MR3_HARVEST_EXTRA = 0.25;

export interface Mr3Perks {
  /** cells added to every reach */
  reach: number;
  /** what an attack past reach costs, times */
  cost: number;
  /** what resource outposts make now, times */
  harvest: number;
}

const NONE: Mr3Perks = { reach: 0, cost: 1, harvest: 1 };

const sql = async <T>(query: string, params: unknown[]) => (await postgres.em.getConnection().execute(query, params, "all")) as T[];

/** What the player's alliance's power-ups give them on Map Room 3 now. */
export const mr3Perks = async (userid: number): Promise<Mr3Perks> => {
  if (!infernoOnlyConfig.enabled || !(userid > 0)) return NONE;
  const rows = await sql<{ powerup: string }>(
    `SELECT p.powerup FROM bym."user" u JOIN bym.alliance_powerup p ON p.alliance_id = u.alliance_id
      WHERE u.userid = ? AND p.active AND p.end_time > ? AND p.powerup IN (?, ?, ?)`,
    [userid, getCurrentDateTime(), AlliancePowerupType.DECLARE_WAR, AlliancePowerupType.CONQUEST, AlliancePowerupType.HARVEST_MOON]);
  if (!rows.length) return NONE;
  const on = (type: AlliancePowerupType) => rows.some((r) => r.powerup === type);
  return {
    reach: on(AlliancePowerupType.DECLARE_WAR) ? MR3_DECLARE_WAR_REACH : 0,
    cost: on(AlliancePowerupType.CONQUEST) ? MR3_CONQUEST : 1,
    harvest: on(AlliancePowerupType.HARVEST_MOON) ? 1 + MR3_HARVEST_EXTRA : 1,
  };
};

// ---- Harvest Moon's runs -------------------------------------------------------------------------------------------

const runsKey = (allianceId: number) => `mr3:harvestruns:${allianceId}`;
const KEEP_SECONDS = 60 * 86_400;

/**
 * A Harvest Moon has started (powerupWatch's notePowerupRan): its hours kept, for what resource outposts made then. The
 * power-up's own row forgets them: once it has run out, it only says when it's charged again.
 */
export const noteHarvestRun = async (allianceId: number, from: number, until: number): Promise<void> => {
  const key = runsKey(allianceId);
  await redis.send("ZADD", [key, String(until), `${from}:${until}`]);
  await redis.send("ZREMRANGEBYSCORE", [key, "-inf", String(getCurrentDateTime() - KEEP_SECONDS)]);
  await redis.expire(key, KEEP_SECONDS);
};

/** The hours the player's alliance's Harvest Moon ran while they were in it, as [from, until], oldest first. */
export const harvestRuns = async (userid: number): Promise<[number, number][]> => {
  if (!infernoOnlyConfig.enabled || !(userid > 0)) return [];
  try {
    const [row] = await sql<{ alliance_id: number | null; joined: string | number | null; active: boolean | null; end_time: number | null; tier: number | null }>(
      `SELECT u.alliance_id, floor(extract(epoch FROM u.alliance_joined_at)) AS joined, p.active, p.end_time, p.tier
         FROM bym."user" u LEFT JOIN bym.alliance_powerup p ON p.alliance_id = u.alliance_id AND p.powerup = ? WHERE u.userid = ?`,
      [AlliancePowerupType.HARVEST_MOON, userid]);
    if (!row?.alliance_id) return [];
    const kept = ((await redis.send("ZRANGE", [runsKey(Number(row.alliance_id)), "0", "-1"])) ?? []) as string[];
    const runs = kept.map((m) => String(m).split(":").map(Number) as [number, number]).filter(([a, b]) => a > 0 && b > a);
    // (one started before its runs were kept: from its row, while that still says it runs)
    const end = Number(row.end_time) || 0;
    const rules = POWERUP_RULES.find((r) => r.type === AlliancePowerupType.HARVEST_MOON);
    if (row.active && rules && end > 0 && !runs.some(([, b]) => b === end)) runs.push([end - runTimeOf(rules, Number(row.tier) || 1), end]);
    // (someone who joined after it began: from when they joined)
    const joined = Number(row.joined) || 0;
    return runs.map(([a, b]) => [Math.max(a, joined), b] as [number, number]).filter(([a, b]) => b > a).sort((a, b) => a[0] - b[0]);
  } catch (e) {
    logger.warn(`MR3 Harvest Moon's runs for ${userid}: ${e}`);
    return [];
  }
};

/** From..until in seconds, the ones Harvest Moon ran in counted a quarter more. */
export const harvestSeconds = (runs: [number, number][], from: number, until: number): number => {
  if (until <= from) return 0;
  let ran = 0;
  let done = from;
  for (const [a, b] of runs) {
    const s = Math.max(a, done);
    const e = Math.min(b, until);
    if (e > s) {
      ran += e - s;
      done = e;
    }
  }
  return until - from + ran * MR3_HARVEST_EXTRA;
};
