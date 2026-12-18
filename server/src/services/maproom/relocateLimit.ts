import { redis } from "../../server.js";

/**
 * Inferno-only, 17 December (late), the user's "Relocation in MR2 or MR3 should be limited to 1 per minute": a player
 * relocates on each map at most once a minute (Map Room 2's Relocate, controllers/maproom/v2/relocateAnywhere.ts; Map
 * Room 3's, moveMr3Home, which also keeps its own once-a-day wait for players). Admins too; the admin panel's moves
 * of a player's Map Room 3 home don't count.
 */
export const RELOCATE_EVERY_SECONDS = 60;

const keyOf = (map: "mr2" | "mr3", userid: number) => `relocated:${map}:${userid}`;

/** Seconds before the player may relocate on this map again (0: now). */
export const relocateWait = async (map: "mr2" | "mr3", userid: number): Promise<number> => {
  const ttl = Number(await redis.ttl(keyOf(map, userid)).catch(() => -2));
  return ttl > 0 ? ttl : 0;
};

/** The refusal's words. */
export const relocateWaitText = (seconds: number) =>
  `You can relocate once a minute: try again in ${seconds} second${seconds == 1 ? "" : "s"}.`;

/** A relocation on this map done: the next one in a minute. */
export const relocated = async (map: "mr2" | "mr3", userid: number): Promise<void> => {
  await redis.set(keyOf(map, userid), "1", "EX", RELOCATE_EVERY_SECONDS).catch(() => null);
};
