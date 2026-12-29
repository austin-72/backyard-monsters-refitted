import { logger } from "../../utils/logger.js";
import { redis } from "../../server.js";
import type { Conn } from "./room.js";

/**
 * Inferno-only (29 December, the owner's: "a few of the mini games could use some improvements"): how good the bots
 * are in the games played alone on the server's arenas (Fusebug Blast, Lava Floor, Bone Brawl, Ember Hockey, Soul
 * Snatch). They always played their best: Soul Snatch had been lost 26 times of 26 and Ember Hockey 33 of 35. Now a
 * level from 1 to 10 for each player and game: a win raises it by one, two losses lower it by one, so it settles
 * where the player wins about a match in three or better. 10 is the bots as they were.
 *
 * Kept in Redis (arcade-bots:<user id>, a hash: game -> the level's halves, 2 to 20), read when the player's socket
 * opens. Lost, everyone starts again at FIRST.
 */
export const BOT_GAMES = ["fusebug", "lavafloor", "bonebrawl", "hockey", "soulsnatch"];
export const TOP_LEVEL = 10;
/** Halves of a level: a new player's bots are level 3. */
const FIRST = 6;
const KEY = (uid: number) => `arcade-bots:${uid}`;

export const loadBotLevels = async (conn: Conn) => {
  const kept = (await redis.hgetall(KEY(conn.uid)).catch(() => null)) as Record<string, string> | null;
  conn.bots ??= {};
  for (const g of BOT_GAMES) {
    const n = Number(kept?.[g]);
    if (conn.bots[g] == null && Number.isInteger(n) && n >= 2 && n <= TOP_LEVEL * 2) conn.bots[g] = n;
  }
};

const halves = (conn: Conn | null | undefined, game: string) => conn?.bots?.[game] ?? FIRST;

/** The bots' level (1 to 10) for this player's next match alone. */
export const botLevel = (conn: Conn | null | undefined, game: string) => Math.floor(halves(conn, game) / 2);

/** A level as a skill: 0 (level 1) to 1 (level 10: the bots at their best). */
export const skillOf = (level: number) => Math.max(0, Math.min(1, (level - 1) / (TOP_LEVEL - 1)));

/** A match alone is over: the level it was played at and the next one. */
export const afterMatch = (conn: Conn | null | undefined, uid: number, game: string, result: "win" | "loss" | "draw") => {
  const was = halves(conn, game);
  const now = Math.max(2, Math.min(TOP_LEVEL * 2, was + (result === "win" ? 2 : result === "loss" ? -1 : 0)));
  if (conn) (conn.bots ??= {})[game] = now;
  if (now !== was) void Promise.resolve(redis.hset(KEY(uid), { [game]: String(now) })).catch((e: unknown) => logger.warn(`Arcade: ${e}`));
  return [Math.floor(was / 2), Math.floor(now / 2)];
};
