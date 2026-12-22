import type { User } from "../../database/models/user.model.js";
import { BaseType } from "../../enums/Base.js";
import { infernoOnlyConfig } from "../../config/InfernoOnlyConfig.js";
import { postgres } from "../../server.js";
import { hfoFinalWaveWon } from "../events/hfo.js";
import { acceptedInvites, INVITE_UNLOCKS, inviteLockText, inviteLooksFree, invitesForLooks } from "../user/referrals.js";
import { calculateBaseLevel } from "../base/calculateBaseLevel.js";
import type { OwnerFacts, PlayerFacts } from "../user/playerFacts.js";

/**
 * Inferno-only (10 October): the D.A.V.E. Club's ground for the main yard. Every ground the game has can be
 * chosen: the overworld's four, the Inferno's lava, the outposts' and wild yards' eight (the map cells' grounds),
 * and Hell Freezes Over's frozen ground once the player has won its last wave (wave 13). Kept on the main save
 * (bym.save.io_terrain) and sent with every load of that yard (io_terrain), so visitors and attackers see it too.
 * The game's names and pictures: com/monsters/subscriptions/IoTerrainPopup.ts.
 */

export const TERRAINS = [
  "lava",
  "hell_land1", "hell_land2", "hell_land3", "hell_land4", "hell_land5", "hell_land6", "hell_sand1", "hell_sand2",
  "grass", "rock", "sand", "crater",
  "hfo_frozen",
  "io_ashfall", "io_obsidian", "io_soulfire",
  "io_sulfur", "io_magma", "io_witchfire", "io_bloodstone", "io_gilded",
  "io_cinder", "io_amethyst", "io_hellforge",
] as const;

/**
 * (27 November, 72's suggestion: "more animated yard backgrounds available based on outpost count") Moving grounds
 * opened by how many outposts the player holds (their saves of type outpost, as the anticheat counts them).
 */
export const OUTPOST_GROUNDS: Record<string, number> = { io_sulfur: 50, io_magma: 100, io_witchfire: 250, io_bloodstone: 500, io_gilded: 1000 };

/** (27 November, 72's suggestion: "3 more backgrounds, unlocked by being level 30,40,50") Opened by the main yard's level. */
export const LEVEL_GROUNDS: Record<string, number> = { io_cinder: 30, io_amethyst: 40, io_hellforge: 50 };

/**
 * A player's level: their main yard's, worked out from its points and value as the game does (calculateBaseLevel).
 * (27 November, the user's: "I am level 49 and have none unlocked": bym.save's own level column stays 1, it is
 * only set on the copy a load sends; it was read here.)
 */
export const playerLevel = async (userid: number): Promise<number> => {
  const rows = (await postgres.em.getConnection().execute(`SELECT points, basevalue FROM bym.save WHERE userid = ? AND type = ? LIMIT 1`, [userid, BaseType.MAIN], "all")) as { points: string | number | null; basevalue: string | number | null }[];
  if (!rows[0]) return 0;
  return calculateBaseLevel(String(rows[0].points ?? "0"), String(rows[0].basevalue ?? "0"));
};

/** (22 December: from what was read already) */
export const levelOf = (f: PlayerFacts) => (f.points === null && f.basevalue === null ? 0 : calculateBaseLevel(String(f.points ?? "0"), String(f.basevalue ?? "0")));

/** How many outposts a player holds. */
export const outpostsHeld = async (userid: number): Promise<number> => {
  const rows = (await postgres.em.getConnection().execute(`SELECT count(*) AS n FROM bym.save WHERE saveuserid = ? AND type = ? AND coalesce(mapversion, 2) <> 3`, [userid, BaseType.OUTPOST], "all")) as { n: string }[];
  return Number(rows[0]?.n ?? 0) || 0;
};

/** Grounds that need Hell Freezes Over's last wave won. */
export const HFO_TERRAINS = new Set<string>(["hfo_frozen"]);

export class TerrainError extends Error {}

export const terrainEnabled = () => infernoOnlyConfig.enabled;

/** The ground chosen for a main yard (by its owner), or null (the yard's own). */
export const terrainOf = async (userid: number, facts?: OwnerFacts | null): Promise<string | null> => {
  if (!terrainEnabled() || !userid) return null;
  const rows = facts?.userid === userid ? [facts] : (await postgres.em.getConnection().execute(`SELECT io_terrain FROM bym.save WHERE userid = ? AND type = ? LIMIT 1`, [userid, BaseType.MAIN])) as { io_terrain: string | null }[];
  const t = rows[0]?.io_terrain ?? null;
  return t && (TERRAINS as readonly string[]).includes(t) ? t : null;
};

/**
 * What the window may offer this player: every ground, the frozen one once wave 13 is won, the invite grounds
 * (12 October: Ashfall, Obsidian Glass, Soulfire Rift) once 1, 2 and 3 friends have joined through their link, and the
 * outpost grounds (27 November) once they hold 50, 100, 250, 500 and 1000 outposts, and the level grounds (the same day)
 * at level 30, 40 and 50.
 */
export const terrainsFor = async (userid: number, facts?: PlayerFacts | null): Promise<string[]> => {
  // (27 November, the user's: "unlock everything for admins/mods in terms of grounds/chat names in dave club")
  if (await inviteLooksFree(userid, facts).catch(() => false)) return [...TERRAINS];
  const hfo = await hfoFinalWaveWon(userid, facts).catch(() => false);
  const invites = facts ? facts.paid : await invitesForLooks(userid).catch(() => 0);
  const outposts = facts ? facts.outposts : await outpostsHeld(userid).catch(() => 0);
  const level = facts ? levelOf(facts) : await playerLevel(userid).catch(() => 0);
  return TERRAINS.filter((t) => (hfo || !HFO_TERRAINS.has(t)) && invites >= (INVITE_UNLOCKS.grounds[t] ?? 0) && outposts >= (OUTPOST_GROUNDS[t] ?? 0) && level >= (LEVEL_GROUNDS[t] ?? 0));
};

/** Chooses the main yard's ground ("lava" puts it back to the Inferno's own). */
export const setTerrain = async (user: User, raw: unknown): Promise<string> => {
  if (!terrainEnabled()) throw new TerrainError("Grounds can't be chosen here.");
  const terrain = String(raw ?? "");
  if (!(TERRAINS as readonly string[]).includes(terrain)) throw new TerrainError("There is no such ground.");
  // (admins and moderators: every ground, whatever opens it)
  const free = await inviteLooksFree(user.userid).catch(() => false);
  if (free) {
    // (nothing to check)
  } else if (HFO_TERRAINS.has(terrain) && !(await hfoFinalWaveWon(user.userid).catch(() => false))) {
    throw new TerrainError("Win the last wave of Hell Freezes Over to have its frozen ground.");
  }
  const outpostsNeed = free ? 0 : (OUTPOST_GROUNDS[terrain] ?? 0);
  if (outpostsNeed > 0) {
    const held = await outpostsHeld(user.userid);
    if (held < outpostsNeed) throw new TerrainError(`Hold ${outpostsNeed.toLocaleString("en-US")} outposts to have this ground (you hold ${held.toLocaleString("en-US")}).`);
  }
  const levelNeed = free ? 0 : (LEVEL_GROUNDS[terrain] ?? 0);
  if (levelNeed > 0) {
    const level = await playerLevel(user.userid);
    if (level < levelNeed) throw new TerrainError(`Reach level ${levelNeed} to have this ground (you are level ${level}).`);
  }
  const need = free ? 0 : (INVITE_UNLOCKS.grounds[terrain] ?? 0);
  if (need > 0) {
    if ((await invitesForLooks(user.userid)) < need) throw new TerrainError(inviteLockText(need, await acceptedInvites(user.userid)));
  }
  const done = (await postgres.em.getConnection().execute(`UPDATE bym.save SET io_terrain = ? WHERE userid = ? AND type = ? RETURNING basesaveid`, [terrain === "lava" ? null : terrain, user.userid, BaseType.MAIN])) as unknown[];
  if (!done.length) throw new TerrainError("Your yard could not be found.");
  return terrain;
};
