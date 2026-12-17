import { infernoOnlyConfig } from "../../config/InfernoOnlyConfig.js";
import { BaseType } from "../../enums/Base.js";
import { postgres } from "../../server.js";
import { logger } from "../../utils/logger.js";

/**
 * Inferno-only (16 December, admintester's #112: "Make it so that bases that were previously wrecked past 90% heal on
 * their own after 7 days of no activity"): a player's main yard or outpost wrecked `wrecked`% or more
 * (InfernoOnlyConfig.idleHeal), whose save hasn't changed for `days` days (no owner's save, no attack's save: both move
 * savetime) and with no attack started on it in that time, is made whole: every building at full health
 * (buildinghealthdata emptied, as the Gauntlet's healYard), damage and destroyed 0. Nothing else of the yard changes.
 * Its owner's next load shows it repaired; Map Room 1 and 2 show it whole.
 *
 * A sweep every 30 minutes (and a minute after the server starts). Returns the yards healed.
 */
export const healIdleWrecks = async (now = Math.floor(Date.now() / 1000)): Promise<{ baseid: string; userid: number }[]> => {
  const cfg = infernoOnlyConfig.idleHeal;
  if (!infernoOnlyConfig.enabled || !cfg?.enabled) return [];
  const since = now - Math.max(1, Number(cfg.days) || 7) * 86400;
  const wrecked = Math.max(1, Math.min(100, Number(cfg.wrecked) || 90));
  const rows = (await postgres.em.fork().getConnection().execute(
    `UPDATE bym.save s SET buildinghealthdata = '{}'::jsonb, damage = 0, destroyed = 0
      WHERE s.type IN (?, ?) AND s.damage >= ? AND s.savetime < ?
        AND NOT EXISTS (
          SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(s.attacks::jsonb) = 'array' THEN s.attacks::jsonb ELSE '[]'::jsonb END) e
           WHERE coalesce((e->>'starttime')::bigint, 0) >= ?)
      RETURNING s.baseid, s.saveuserid AS userid`,
    [BaseType.MAIN, BaseType.OUTPOST, wrecked, since, since],
    "all"
  )) as { baseid: string; userid: number }[];
  // (17 December, the user's answer on Map Room 3's places: "2 (7 days later like in our mr2)": a Map Room 3 place,
  // a player's or still wild, at any damage (one of a player's is taken at 90%, so it would never be "wrecked"), made
  // whole after the same `days` untouched; the original's repairs are its card's (services/maproom/v3/mr3Repair.ts))
  const mr3 = (await postgres.em.fork().getConnection().execute(
    `UPDATE bym.save s SET buildinghealthdata = '{}'::jsonb, damage = 0, destroyed = 0
      WHERE s.type <> ? AND (s.damage > 0 OR s.destroyed > 0) AND s.savetime < ?
        AND length(s.baseid::text) = 15 AND left(s.baseid::text, 1) = '3'
        AND NOT EXISTS (
          SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(s.attacks::jsonb) = 'array' THEN s.attacks::jsonb ELSE '[]'::jsonb END) e
           WHERE coalesce((e->>'starttime')::bigint, 0) >= ?)
      RETURNING s.baseid, s.saveuserid AS userid`,
    [BaseType.MAIN, since, since],
    "all"
  )) as { baseid: string; userid: number }[];
  return [...rows, ...mr3].map((r) => ({ baseid: String(r.baseid), userid: Number(r.userid) }));
};

let timer: ReturnType<typeof setInterval> | null = null;

/** Every 30 minutes (started with the server, Inferno-only servers only). */
export const startIdleHeal = () => {
  if (timer || !infernoOnlyConfig.enabled) return;
  const run = () =>
    healIdleWrecks()
      .then((healed) => {
        if (healed.length) logger.info(`Idle wrecks: ${healed.length} yard(s) made whole after ${infernoOnlyConfig.idleHeal.days} days untouched: ${healed.map((h) => h.baseid).join(", ")}`);
      })
      .catch((e) => logger.error(`Idle wrecks: the heal failed: ${e}`));
  timer = setInterval(run, 30 * 60 * 1000);
  timer.unref?.();
  setTimeout(run, 60 * 1000).unref?.();
};
