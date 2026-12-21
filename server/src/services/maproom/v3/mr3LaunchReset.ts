import { postgres, redis } from "../../../server.js";
import { logger } from "../../../utils/logger.js";
import { EnumYardType } from "../../../enums/EnumYardType.js";
import { MapRoomVersion } from "../../../enums/MapRoom.js";
import { infernoOnlyConfig } from "../../../config/InfernoOnlyConfig.js";
import { MR3_OPENS_AT } from "./ioMr3.js";
import { reloadMr3Wild } from "./mr3Wild.js";

/**
 * Inferno-only (18 December evening, the user's "Schedule a reset of MR3 to happen 30 minutes before launch"): at
 * MR3_RESET_AT (Sunday 20 December 2026, 11:30 in Chicago, half an hour before Map Room 3 opens to everyone) Map Room 3
 * starts afresh, so nobody (the staff who tested it) begins with a head start:
 *  - every place held on it (resource outposts, strongholds, defenders) back to the wild, their yards gone;
 *  - every wild yard stored from an attack or a look (damaged ones) gone: the map makes them whole again;
 *  - the wrecked and moved tribe yards (bym.io_mr3_wild) back where the map has them;
 *  - every home on it gone (each made again, somewhere new, the first time its player opens Map Room 3);
 *  - Redis: what was banked when, the moves' waits, the repairs' timers, the attacks' holders, the locks.
 * Main yards (a home cell's base id is its player's main yard: never removed), Map Room 2, bookmarks, quests and the
 * attack logs are kept. Everything removed is copied first, as JSON, into bym.io_mr3_reset_backup (one row a table).
 *
 * Once: a Redis mark (mr3:launchreset:done) and the backup table's row. If the server is down at 11:30 it runs when it
 * starts again, as long as Map Room 3 hasn't opened yet; after the opening it never runs (it would take players' places).
 */
export const MR3_RESET_AT = Date.parse("2026-12-20T17:30:00Z");
const DONE_KEY = "mr3:launchreset:done";

const sql = async (q: string, params: unknown[] = []) => postgres.em.getConnection().execute(q, params);

/** Runs the reset now (the timer's, or an admin's): how many of each went. */
export const mr3LaunchReset = async (by = "timer"): Promise<Record<string, number>> => {
  const P = EnumYardType.PLAYER;
  const V3 = MapRoomVersion.V3;
  await sql(`CREATE TABLE IF NOT EXISTS bym.io_mr3_reset_backup (id serial PRIMARY KEY, at timestamptz NOT NULL DEFAULT now(), what text NOT NULL, data jsonb)`);
  // (the copies first: the Map Room 3 cells, the yards of its places (never a main yard), the moved tribe yards)
  await sql(`INSERT INTO bym.io_mr3_reset_backup (what, data) SELECT 'world_map_cell', coalesce(jsonb_agg(to_jsonb(c)), '[]'::jsonb) FROM bym.world_map_cell c WHERE c.map_version = ?`, [V3]);
  await sql(
    `INSERT INTO bym.io_mr3_reset_backup (what, data) SELECT 'save', coalesce(jsonb_agg(to_jsonb(s)), '[]'::jsonb) FROM bym.save s
     WHERE s.type <> 'main' AND s.baseid IN (SELECT baseid FROM bym.world_map_cell WHERE map_version = ? AND base_type <> ? AND baseid IS NOT NULL)`,
    [V3, P]
  );
  await sql(`INSERT INTO bym.io_mr3_reset_backup (what, data) SELECT 'io_mr3_wild', coalesce(jsonb_agg(to_jsonb(w)), '[]'::jsonb) FROM bym.io_mr3_wild w`).catch(() => null);
  const saves = await sql(
    `DELETE FROM bym.save WHERE type <> 'main' AND baseid IN (SELECT baseid FROM bym.world_map_cell WHERE map_version = ? AND base_type <> ? AND baseid IS NOT NULL) RETURNING 1`,
    [V3, P]
  );
  const held = await sql(`SELECT count(*)::int AS n FROM bym.world_map_cell WHERE map_version = ? AND uid > 0 AND base_type IN (?, ?, ?)`, [V3, EnumYardType.RESOURCE, EnumYardType.STRONGHOLD, EnumYardType.FORTIFICATION]);
  const homes = await sql(`SELECT count(*)::int AS n FROM bym.world_map_cell WHERE map_version = ? AND base_type = ?`, [V3, P]);
  const cells = await sql(`DELETE FROM bym.world_map_cell WHERE map_version = ? RETURNING 1`, [V3]);
  const wild = await sql(`DELETE FROM bym.io_mr3_wild RETURNING 1`).catch(() => []);
  await reloadMr3Wild().catch((err) => logger.error(`MR3 reset: wild yards not reloaded: ${err}`));
  let keys = 0;
  for (const pattern of ["mr3:bank:*", "mr3:moved:*", "mr3:atkholder:*", "mr3:home:*", "mr3:homes:*", "mr3:movelock:*", "mr3:takeover:*", "relocated:mr3:*", "mr3:pending:*", "mr3:attacking:*", "mr3:paid:*", "mr3:pricecap:*", "mr3:pay:*", "mr3:atkbegan:*", "mr3:atkarmy:*", "mr3:atkyards:*", "mr3:catfar:*", "mr3:repairnow:*", "mr3:atkhoused:*", "mr3:spent:*", "loot:tribe:*"]) {
    let cursor = "0";
    do {
      const [next, found] = (await redis.scan(cursor, "MATCH", pattern, "COUNT", 500)) as [string, string[]];
      cursor = next;
      if (found.length) keys += Number(await redis.del(...found));
    } while (cursor !== "0");
  }
  keys += Number(await redis.del("mr3:repairs").catch(() => 0));
  await import("../../../controllers/maproom/v3/ioMr3.js").then((m) => m.mr3MinimapForget()).catch(() => null);
  const out = {
    held: Number((held as { n: number }[])[0]?.n) || 0,
    homes: Number((homes as { n: number }[])[0]?.n) || 0,
    cells: (cells as unknown[]).length,
    saves: (saves as unknown[]).length,
    wild: (wild as unknown[]).length,
    redisKeys: keys,
  };
  await redis.set(DONE_KEY, String(Date.now()));
  logger.info(`MAP ROOM 3 RESET (${by}): ${out.held} place(s) held, ${out.homes} home(s), ${out.cells} cell(s), ${out.saves} yard(s), ${out.wild} moved tribe yard(s), ${out.redisKeys} Redis key(s) cleared; copies in bym.io_mr3_reset_backup`);
  return out;
};

let timer: ReturnType<typeof setTimeout> | null = null;

/** At the server's start: the reset at MR3_RESET_AT, or now if that's past and Map Room 3 isn't open yet. */
export const startMr3LaunchReset = async (): Promise<void> => {
  if (!infernoOnlyConfig.enabled) return;
  if (await redis.get(DONE_KEY)) return;
  const fire = async () => {
    logger.info("MR3 reset: due now");
    try {
      if (await redis.get(DONE_KEY)) return;
      if (Date.now() >= MR3_OPENS_AT) {
        logger.warn("MR3 reset: not run: Map Room 3 has opened (it would take players' places)");
        return;
      }
      if ((await redis.set("mr3:launchreset:lock", "1", "EX", "300", "NX")) !== "OK") return;
      await mr3LaunchReset();
    } catch (err) {
      logger.error(`MR3 reset failed: ${err}`);
    }
  };
  // (IO_MR3_RESET_IN_MS: for a test only, the reset that many ms after the start, the opening's check as before)
  const testIn = Number(process.env.IO_MR3_RESET_IN_MS);
  const wait = testIn > 0 ? testIn : MR3_RESET_AT - Date.now();
  if (wait <= 0) {
    await fire();
    return;
  }
  // (setTimeout can't wait more than about 24.8 days; the opening is days away at most)
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => void fire(), Math.min(wait, 2_000_000_000));
  logger.info(`MR3 reset: at ${new Date(Date.now() + wait).toISOString()} (in ${Math.round(wait / 60000)} minutes)`);
};
