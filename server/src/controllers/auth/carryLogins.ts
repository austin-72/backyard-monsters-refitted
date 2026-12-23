import { carryDevice } from "../../middleware/auth.js";
import { carrySavedLogins } from "../../services/user/savedLogins.js";
import type { KoaController } from "../../utils/KoaController.js";

/**
 * Inferno-only (22 December): this browser's login cookies, from before the game's page moved to Cloudflare Pages, made
 * good on the API's address too (utils/siteCookies.ts). The page asks it once, through its own address (the old cookies
 * go only there; client-web/pages/worker.js passes it on). Gives nothing away: how many there were.
 */
export const carryLogins: KoaController = async (ctx) => {
  const device = carryDevice(ctx);
  ctx.status = 200;
  ctx.body = { error: 0, device: device ? 1 : 0, saved: carrySavedLogins(ctx) };
};
