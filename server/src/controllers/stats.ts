import { infernoOnlyConfig } from "../config/InfernoOnlyConfig.js";
import { Status } from "../enums/StatusCodes.js";
import { publicStats } from "../services/stats/serverStats.js";
import { logger } from "../utils/logger.js";
import type { KoaController } from "../utils/KoaController.js";

/**
 * Inferno-only (30 November, the user's): GET /stats/data, the numbers of the public stats page (/stats,
 * public/docs/stats.html): players online and over time, uptime, the server's totals. No sign-in; counts only,
 * nobody named (services/stats/serverStats.ts). Made again at most every minute (the totals every 10).
 */
export const statsData: KoaController = async (ctx) => {
  if (!infernoOnlyConfig.enabled) {
    ctx.status = Status.NOT_FOUND;
    return;
  }
  try {
    ctx.body = await publicStats();
    ctx.set("Cache-Control", "public, max-age=60");
  } catch (err) {
    logger.warn(`Stats: the page's numbers not made: ${err}`);
    ctx.status = 503;
    ctx.body = { error: "The stats aren't ready. Try again in a minute." };
  }
};
