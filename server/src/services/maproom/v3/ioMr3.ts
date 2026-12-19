import { mr3WildEvict } from "./mr3Wild.js";
import { storageCeiling } from "../../anticheat/saveChecks.js";
import { RequestContext } from "@mikro-orm/core";
import { logger } from "../../../utils/logger.js";
import { postgres, redis } from "../../../server.js";
import { roleOf } from "../../../chat/chatModeration.js";
import { User } from "../../../database/models/user.model.js";
import { Save } from "../../../database/models/save.model.js";
import { World } from "../../../database/models/world.model.js";
import { WorldMapCell } from "../../../database/models/worldmapcell.model.js";
import { MapRoom3, MapRoomVersion } from "../../../enums/MapRoom.js";
import { EnumYardType } from "../../../enums/EnumYardType.js";
import { Status } from "../../../enums/StatusCodes.js";
import { ClientSafeError } from "../../../middleware/clientSafeError.js";
import { infernoOnlyConfig, mapRoom3Enabled } from "../../../config/InfernoOnlyConfig.js";
import { IO_MR3_ECONOMY, MIN_PLAYER_DISTANCE, PLAYER_RANGE, STRUCTURE_RANGE } from "../../../config/MapRoom3Config.js";
import { isStaff } from "../../admin/admin.js";
import { tagOf } from "../../alliance/allianceTag.js";
import { isDeadCell, getGeneratedCells, cellKey } from "./generateCells.js";
import { getHexDistance } from "./getHexNeighborOffsets.js";
import { mr3CellTribe } from "./mr3Tribes.js";
import { calculateStructureLevel } from "./calculateStructureLevel.js";
import { getDefenderCoords } from "./getDefenderCoords.js";
import { relocated, relocateWait, relocateWaitText } from "../relocateLimit.js";
import { isAttackActive } from "../../base/isAttackActive.js";
import { getCurrentDateTime } from "../../../utils/getCurrentDateTime.js";
import { generateBaseId } from "../../../utils/generateBaseId.js";

/**
 * Inferno-only Map Room 3 (15 December, the user's): a third map, beside Map Room 1 and 2, that everyone is on at
 * once, as Map Room 1 is. Unlike the original game it is never a move: the yard stays where it is on Map Room 2,
 * keeps Map Room 2's rules, and Map Room 3 is a map to attack from.
 *
 * - One Map Room 3 per Map Room 2 world, with the same players: its cells are that world's, with map_version 3
 *   (world_map_cell keeps both maps apart by map_version). 250 x 250 (enums/MapRoom.ts).
 * - A player's place on it is a PLAYER cell of their own (their main yard's base id), made the first time they open it
 *   (mr3Home); it is not the save's cell, which stays Map Room 2's. No defender cells around it (the user's #11).
 * - What they take there (resource cells, strongholds) are their Map Room 3 holdings: cells of theirs with map_version
 *   3, never in the save's outpost list (Map Room 2's).
 * - Admins and moderators (any panel role, and the chat's moderators) have it at once; everyone else once the panel's switch is on
 *   or at MR3_OPENS_AT (Sunday 20 December 2026, noon in Chicago) (mr3Public).
 */

// ---- who has it --------------------------------------------------------------------------------------------------

const PUBLIC_KEY = "admin:mr3:public";
let publicCache = { value: false, at: 0 };

/**
 * (18 December, night, the user's: "set the release timing for MR3 to be this Sunday at noon Chicago time") Map Room 3
 * opens to everyone at this time by itself: Sunday 20 December 2026, 12:00 in Chicago (18:00 UTC). Until then its
 * button shows those who don't have it a countdown (flag io_mr3_opens). The panel's switch can open it sooner.
 */
export const MR3_OPENS_AT = Date.parse("2026-12-20T18:00:00Z");

/** The panel's switch, or the opening time passed: Map Room 3 for everyone (else admins and moderators only). */
export const mr3Public = async (): Promise<boolean> => {
  if (Date.now() >= MR3_OPENS_AT) return true;
  if (Date.now() - publicCache.at >= 5000) {
    let value = false;
    try {
      value = (await redis.get(PUBLIC_KEY)) === "1";
    } catch {
      value = publicCache.value;
    }
    publicCache = { value, at: Date.now() };
  }
  return publicCache.value;
};

export const setMr3Public = async (on: boolean): Promise<void> => {
  if (on) await redis.set(PUBLIC_KEY, "1");
  else await redis.del(PUBLIC_KEY);
  publicCache = { value: on, at: Date.now() };
};

/** Whether this player has Map Room 3 (off this server's Inferno-only mode, the old setting decides). */
export const mr3Allowed = async (user?: User | null): Promise<boolean> => {
  if (!infernoOnlyConfig.enabled) return mapRoom3Enabled();
  if (!user) return false;
  // (16 December, the user's: "Make sure mods can enter MR3": the chat's moderators too (user.chat_mod, the panel's
  // Mod switch), not only the panel's roles)
  return isStaff(user) || (await mr3Public()) || (await roleOf(user.userid, user.username ?? "").catch(() => null)) != null;
};

export const mr3Refusal = (message: string, status = Status.CONFLICT) =>
  new ClientSafeError({ message, status, data: { io_refused: "mr3" }, isClientFriendly: true });

/** Route guard: Map Room 3's requests, for those who have it. */
export const requireMr3 = async (ctx: any, next: () => Promise<unknown>) => {
  if (!(await mr3Allowed(ctx.authUser))) throw mr3Refusal("Map Room 3 isn't open yet.", Status.FORBIDDEN);
  await next();
};

// ---- a player's place ----------------------------------------------------------------------------------------------

/** A cell a home may take: no structure (a tribe outpost may be built over: it is only a wild yard), no one's cell. */
const freeForHome = (db: { base_type: number; uid: number } | undefined, x: number, y: number): boolean => {
  if (db) return db.base_type === EnumYardType.OUTPOST && !db.uid;
  const gen = getGeneratedCells().get(cellKey(x, y));
  // (Inferno-only: not in a lava lake or pool, nor in a spire wall)
  if (isDeadCell(gen)) return false;
  return gen?.type === undefined || gen.type === EnumYardType.OUTPOST;
};

/** The player's Map Room 3 home cell on their world, or null. */
export const findMr3Home = async (userid: number, worldid: string) =>
  postgres.em.findOne(WorldMapCell, { uid: userid, world: worldid, map_version: MapRoomVersion.V3, base_type: EnumYardType.PLAYER });

/**
 * A free place for a home: inside the map's margin, on terrain or a tribe outpost, at least MIN_PLAYER_DISTANCE from
 * any other player's home. Tries random places, then walks the map from a random one.
 */
const findHomePlace = async (worldid: string, notUser: number): Promise<{ x: number; y: number }> => {
  const em = postgres.em.fork();
  const homes = await em.find(WorldMapCell, { world: worldid, map_version: MapRoomVersion.V3, base_type: EnumYardType.PLAYER, uid: { $gt: 0, $ne: notUser } }, { fields: ["x", "y"] });
  const taken = await em.find(WorldMapCell, { world: worldid, map_version: MapRoomVersion.V3 }, { fields: ["x", "y", "base_type", "uid"] });
  const byKey = new Map(taken.map((c) => [cellKey(c.x, c.y), c]));
  // (17 December: the map wraps round, so it has no edge to keep off: anywhere on it)
  const W = MapRoom3.WIDTH;
  const H = MapRoom3.HEIGHT;
  const ok = (x: number, y: number) =>
    freeForHome(byKey.get(cellKey(x, y)), x, y) && homes.every((h) => getHexDistance(h.x, h.y, x, y) >= MIN_PLAYER_DISTANCE);
  for (let i = 0; i < 400; i++) {
    const x = Math.floor(Math.random() * W);
    const y = Math.floor(Math.random() * H);
    if (ok(x, y)) return { x, y };
  }
  const start = Math.floor(Math.random() * W * H);
  for (let k = 0; k < W * H; k++) {
    const n = (start + k) % (W * H);
    const x = n % W;
    const y = Math.floor(n / W);
    if (ok(x, y)) return { x, y };
  }
  throw mr3Refusal("Map Room 3 is full on your world.");
};

/**
 * Inferno-only (18 December, the pre-launch list's #4, "sure, fix"): one home placed at a time on a world, so players
 * opening Map Room 3 together at the opening can't land on the same cell or too close (each reads the homes, then
 * writes). A short Redis lock per world, waited for (up to 20 s, the placing takes well under a second).
 */
const withWorldHomeLock = async <T>(worldid: string, fn: () => Promise<T>): Promise<T> => {
  const lock = `mr3:homes:${worldid}`;
  const token = String(Math.random());
  for (let i = 0; ; i++) {
    if ((await redis.set(lock, token, "EX", "15", "NX")) === "OK") break;
    if (i >= 200) throw mr3Refusal("Map Room 3 is busy: please try again in a moment.");
    await new Promise((r) => setTimeout(r, 100));
  }
  try {
    return await fn();
  } finally {
    if ((await redis.get(lock).catch(() => null)) === token) await redis.del(lock).catch(() => 0);
  }
};

/** Writes a home cell at x, y (a tribe outpost there, and its yard, give way). */
const placeHome = async (user: User, save: Save, x: number, y: number): Promise<WorldMapCell> => {
  const em = postgres.em;
  const old = await em.find(WorldMapCell, { world: save.worldid!, map_version: MapRoomVersion.V3, x, y }, { populate: ["save"] });
  for (const c of old) {
    if (c.save) em.remove(c.save);
    em.remove(c);
  }
  // (17 December: a tribe yard that moved here (mr3Wild) goes somewhere else)
  await mr3WildEvict(save.worldid!, x, y);
  const world = em.getReference(World, save.worldid!);
  const gen = getGeneratedCells().get(cellKey(x, y));
  const home = new WorldMapCell(world, x, y, gen?.altitude ?? 50);
  home.uid = user.userid;
  home.base_type = EnumYardType.PLAYER;
  home.baseid = save.baseid;
  home.map_version = MapRoomVersion.V3;
  em.persist(home);
  await em.flush();
  return home;
};

/**
 * The player's Map Room 3 home, made the first time they open it (the user's #9). Not for a yard that isn't on Map
 * Room 2 yet (no world).
 */
export const mr3Home = async (user: User, save: Save): Promise<WorldMapCell> => {
  if (!save.worldid) throw mr3Refusal("Your yard is not on the map yet.");
  const found = await findMr3Home(user.userid, save.worldid);
  if (found) return found;
  const lock = `mr3:home:${user.userid}`;
  if ((await redis.set(lock, "1", "EX", "30", "NX")) !== "OK") {
    // (a second request made with the first: the first makes it. 18 December, night: waited for as long as the first
    // may queue for its world's home lock (up to 20 s at the opening's rush), not 5 s; given up once the first is done)
    for (let i = 0; i < 100; i++) {
      await new Promise((r) => setTimeout(r, 250));
      const made = await findMr3Home(user.userid, save.worldid);
      if (made) return made;
      if (i >= 4 && !(await redis.exists(lock).catch(() => 1))) break;
    }
    throw mr3Refusal("Please try again in a moment.");
  }
  try {
    return await withWorldHomeLock(save.worldid, async () => {
      const again = await findMr3Home(user.userid, save.worldid!);
      if (again) return again;
      const { x, y } = await findHomePlace(save.worldid!, user.userid);
      return await placeHome(user, save, x, y);
    });
  } finally {
    await redis.del(lock).catch(() => 0);
  }
};

/**
 * Moving the Map Room 3 home: once a minute (17 December, late, the user's "Relocation in MR2 or MR3 should be limited
 * to 1 per minute", and asked whether its once a day should go, "yes"; it was once a day, the user's #10), not while
 * the main yard is being attacked.
 */
export const MR3_MOVE_COOLDOWN = 60;

/** `byAdmin`: moved from the panel, whenever (no wait, and the player's own wait isn't started). */
export const moveMr3Home = async (user: User, save: Save, byAdmin = false): Promise<WorldMapCell> => {
  if (!save.worldid) throw mr3Refusal("Your yard is not on the map yet.");
  if (!byAdmin && isAttackActive(save)) throw mr3Refusal("Your yard is being attacked: try again once it's over.");
  // (17 December, late, the user's "Relocation in MR2 or MR3 should be limited to 1 per minute": admins too; the
  // panel's moves don't count)
  if (!byAdmin) {
    const wait = await relocateWait("mr3", user.userid);
    if (wait > 0) throw mr3Refusal(relocateWaitText(wait));
  }
  const key = `mr3:moved:${user.userid}`;
  const last = Number(await redis.get(key)) || 0;
  const now = getCurrentDateTime();
  if (!byAdmin && last && now - last < MR3_MOVE_COOLDOWN) {
    const left = MR3_MOVE_COOLDOWN - (now - last);
    throw mr3Refusal(relocateWaitText(left));
  }
  // (loop 5, the critics': one move at a time: two at once both passed the wait and both put a home down)
  const lock = `mr3:movelock:${user.userid}`;
  if ((await redis.set(lock, "1", "EX", "30", "NX")) !== "OK") throw mr3Refusal("Your home is already moving.");
  let released = 0;
  try {
    const home = await mr3Home(user, save);
    const worldid = save.worldid;
    return await withWorldHomeLock(worldid, async () => {
      const { x, y } = await findHomePlace(worldid, user.userid);
      // (17 December, admintester's #141: the player's own move is Map Room 3's Relocate, and costs what Map Room 2's
      // does there: every place held on Map Room 3 (resource outposts, strongholds, the defenders taken) goes back to the
      // wild; Map Room 2's outposts and the resources stay. What the resource outposts made so far is banked first.)
      if (!byAdmin) {
        await ioMr3Bank(user, save).catch((err) => logger.warn(`MR3 relocate: no bank for ${user.userid}: ${err}`));
        released = await mr3Release(user.userid, worldid);
      }
      postgres.em.remove(home);
      await postgres.em.flush();
      const moved = await placeHome(user, save, x, y);
      if (!byAdmin) await redis.set(key, String(now), "EX", MR3_MOVE_COOLDOWN);
      if (!byAdmin) await relocated("mr3", user.userid);
      (moved as unknown as { ioReleased?: number }).ioReleased = released;
      return moved;
    });
  } finally {
    await redis.del(lock);
  }
};

/**
 * Every place a player holds on Map Room 3 (resource outposts, strongholds, defenders) let go: its cell and its yard
 * removed, so the place is wild again (a fresh tribe yard there, as the map makes it). Returns how many.
 */
export const mr3Release = async (userid: number, worldid: string): Promise<number> => {
  const em = postgres.em;
  const cells = await em.find(WorldMapCell, {
    uid: userid,
    world: worldid,
    map_version: MapRoomVersion.V3,
    base_type: { $in: [EnumYardType.RESOURCE, EnumYardType.STRONGHOLD, EnumYardType.FORTIFICATION] },
  });
  if (!cells.length) return 0;
  const ids = cells.map((c) => c.baseid).filter((b) => !!b);
  if (ids.length) await em.nativeDelete(Save, { baseid: { $in: ids }, userid });
  for (const c of cells) em.remove(c);
  await em.flush();
  logger.info(`MR3 relocate: ${userid} let go of ${cells.length} place(s)`);
  return cells.length;
};

/** Seconds left before the home may move again (0: now). */
export const mr3MoveWait = async (userid: number): Promise<number> => {
  const last = Number(await redis.get(`mr3:moved:${userid}`)) || 0;
  return last ? Math.max(0, MR3_MOVE_COOLDOWN - (getCurrentDateTime() - last)) : 0;
};

// ---- holdings, range and the price of an attack --------------------------------------------------------------------

export interface Mr3Holding {
  x: number;
  y: number;
  baseid: string;
  type: number;
  level: number;
}

/** The resource cells and strongholds a player holds on Map Room 3 (their cells there, with their yards' levels). */
export const mr3Holdings = async (userid: number, worldid: string): Promise<Mr3Holding[]> => {
  const cells = await postgres.em.find(
    WorldMapCell,
    { uid: userid, world: worldid, map_version: MapRoomVersion.V3, base_type: { $in: [EnumYardType.RESOURCE, EnumYardType.STRONGHOLD] } },
    { populate: ["save"], fields: ["x", "y", "baseid", "base_type", "save.level"] as never },
  );
  return cells.map((c) => ({ x: c.x, y: c.y, baseid: c.baseid, type: c.base_type, level: Number(c.save?.level) || 0 }));
};

/** The original's attack price per cell out of reach, by the attacker's Under Hall level (MapRoom3Cell.ts). */
export const ATTACK_COST_BY_HALL = [0, 100, 200, 400, 800, 1600, 4000, 10000, 25000, 75000, 225000];

/** (17 December, admintester's #119: "the price to attack things out of your range needs to be 10x what it currently is")
 * how many times the original's price in resources an attack out of reach costs (the Shiny price stays the original's). */
// (17 December, admintester's #130: "increase cost by another 5x": 50 times; the Shiny still the original's)
// (18 December: the resources' price is now the user's own table, mr3PriceEach; this is kept for the record)
export const MR3_PRICE_TIMES = 50;

/** The yard's Under Hall level (building type 14). */
export const hallLevel = (buildings: unknown): number => {
  if (!buildings || typeof buildings !== "object") return 0;
  let level = 0;
  for (const b of Object.values(buildings as Record<string, any>)) {
    if (b && typeof b === "object" && Number(b.t) === 14) level = Math.max(level, Number(b.l) || 1);
  }
  return level;
};

/** The game's own conversion of resources to shiny (STORE.GetShinyCostFromTotalResources). */
export const shinyForResources = (total: number): number => Math.ceil(Math.pow(Math.sqrt(total / 2), 0.75));

/**
 * (18 December, the user's, second form) The price of an attack out of reach, as a share of the attacker's storage (of
 * each resource): in percent, by cells past the nearest reach, the user's points, joined by straight lines between them
 * (so each point is exact); 25% from 256 cells on. With 1B of storage: 1 cell 1M each, 45 cells 50M, 256 cells 250M;
 * with 20M: 20k, 1M, 5M. No cells are out of range any more.
 */
export const MR3_PRICE_POINTS: [number, number][] = [
  [1, 0.1], [5, 0.25], [9, 0.5], [13, 1], [17, 1.5], [21, 2], [25, 2.5], [29, 3], [33, 3.5], [37, 4], [41, 4.5], [45, 5],
  [49, 7.5], [65, 10], [97, 15], [256, 25],
];

/** The share (percent) of the storage that an attack `past` cells past the nearest reach costs (0 in reach). */
export const mr3PricePercent = (past: number): number => {
  if (!(past >= 1)) return 0;
  const P = MR3_PRICE_POINTS;
  if (past >= P[P.length - 1][0]) return P[P.length - 1][1];
  for (let i = 1; i < P.length; i++) {
    const [x1, y1] = P[i];
    if (past <= x1) {
      const [x0, y0] = P[i - 1];
      return y0 + ((y1 - y0) * (past - x0)) / (x1 - x0);
    }
  }
  return P[P.length - 1][1];
};

/** The storage the price is a share of: what the game last saved as the main yard's capacity of a resource (r1max ...;
 * the four are the same), never more than the most any yard of the player's could store (storageCeiling), at least
 * 10,000 (a new yard's). */
export const mr3PriceStorage = async (user: User, save: Save): Promise<number> => {
  const res = (save.resources ?? {}) as Record<string, unknown>;
  let cap = 0;
  for (const k of ["r1max", "r2max", "r3max", "r4max"]) cap = Math.max(cap, Math.floor(Number(res[k]) || 0));
  const ceiling = await storageCeiling(user.userid);
  if (Number.isFinite(ceiling)) cap = Math.min(cap, ceiling);
  return Math.max(10_000, cap);
};

/** Each resource's price: the share of the storage, rounded up. */
export const mr3PriceEach = (past: number, storage: number): number => Math.ceil((mr3PricePercent(past) / 100) * storage);

export interface Mr3Price {
  /** Cells the target is past the nearest reach (0: in reach, free). */
  past: number;
  /** Each of the four resources (bone, coal, sulfur and magma: the same of each). */
  each: number;
  /** Or this much shiny instead. */
  shiny: number;
  /** Out of range: it can't be attacked (not given now: the price goes on past every distance, 18 December). */
  far?: boolean;
  /** (18 December) The share of the storage (percent) and the storage it was taken of. */
  percent?: number;
  storage?: number;
}

/**
 * What an attack from Map Room 3 on the cell x, y costs (the user's #24, #25): free within reach, that is within 10
 * cells of the home or within a held structure's own range (2 to 20 cells); past it, each of the four resources at
 * mr3PriceEach (18 December, the user's: a share of the attacker's storage, mr3PricePercent), or the shiny as before
 * (the user's "keep it as it is": for each cell past, the attacker's Under Hall level's price of each of bone, coal and
 * sulfur, in the game's shiny for all of it).
 */
export const mr3AttackPrice = async (user: User, save: Save, x: number, y: number): Promise<Mr3Price> => {
  const home = await mr3Home(user, save);
  let past = Math.max(0, getHexDistance(home.x, home.y, x, y) - PLAYER_RANGE);
  for (const h of await mr3Holdings(user.userid, save.worldid!)) {
    const range = STRUCTURE_RANGE[h.type]?.[h.level] ?? 0;
    past = Math.min(past, Math.max(0, getHexDistance(h.x, h.y, x, y) - range));
  }
  if (past <= 0) return { past: 0, each: 0, shiny: 0 };
  const hall = Math.min(hallLevel(save.buildingdata), ATTACK_COST_BY_HALL.length - 1);
  // (the Shiny as the original's: the user's "Dont make it cost 10x shiny, only 10x resources"; 18 December: "keep it
  // as it is")
  const base = past * ATTACK_COST_BY_HALL[hall];
  const storage = await mr3PriceStorage(user, save);
  return { past, each: mr3PriceEach(past, storage), shiny: base > 0 ? shinyForResources(base * 3) : 0, percent: mr3PricePercent(past), storage };
};

/**
 * Where an attack from Map Room 3 lands (baseModeAttack): another player's main yard, at their Map Room 3 home on the
 * attacker's world; or a Map Room 3 yard of the attacker's world (its base id is the cell's: 3, the world's number, x,
 * y). Anything else isn't on the attacker's Map Room 3. Not one's own.
 */
export const ioMr3Target = async (user: User, attacker: Save, target: Save, baseid: string): Promise<{ x: number; y: number }> => {
  if (!attacker.worldid) throw mr3Refusal("Your yard is not on the map yet.");
  if (Number(target.saveuserid) === user.userid) throw mr3Refusal("That's yours.");
  if (target.type === "main") {
    if (target.worldid !== attacker.worldid) throw mr3Refusal("That yard isn't on your Map Room 3.");
    const home = await findMr3Home(Number(target.saveuserid), attacker.worldid);
    if (!home) throw mr3Refusal("That player isn't on Map Room 3 yet.");
    return { x: home.x, y: home.y };
  }
  const x = parseInt(baseid.slice(-6, -3));
  const y = parseInt(baseid.slice(-3));
  if (!Number.isInteger(x) || !Number.isInteger(y) || baseid !== generateBaseId(attacker.worldid, x, y, MapRoomVersion.V3))
    throw mr3Refusal("That yard isn't on your Map Room 3.");
  return { x, y };
};

/** A Map Room 3 structure's own wmid (resource cell, stronghold, its defenders), as its save keeps it. */
export const isMr3StructureWmid = (wmid: number) =>
  wmid === EnumYardType.RESOURCE || wmid === EnumYardType.STRONGHOLD || wmid === EnumYardType.FORTIFICATION;

/** The Inferno tribe whose yard a Map Room 3 structure is (mr3CellTribe: (x + y) % 4, or Moloch's), as the game knows it. */
export const mr3TribeWmid = (baseid: string): number => {
  const x = parseInt(String(baseid).slice(-6, -3)) || 0;
  const y = parseInt(String(baseid).slice(-3)) || 0;
  return mr3CellTribe(x, y).wmid;
};

// ---- bookmarks -----------------------------------------------------------------------------------------------------

let columnsReady = false;
/** Map Room 3's bookmarks column (migration 20261216_Mr3), for a server whose migrations are run by hand. */
const ensureMr3Columns = async () => {
  if (columnsReady) return;
  await postgres.em.getConnection().execute(`ALTER TABLE bym."user" ADD COLUMN IF NOT EXISTS io_mr3_bookmarks jsonb NULL`);
  columnsReady = true;
};

const MAX_BOOKMARK_BYTES = 64 * 1024;

/**
 * Map Room 3's bookmarks (the user's #41), apart from Map Room 2's: the game's Map Room 3 form, a version and three
 * lists (custom, enemies, friends) of { x, y, n }. Anything else is refused.
 */
const cleanBookmarks = (raw: unknown): Record<string, unknown> | null => {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!/^[a-z_]{1,24}$/i.test(k)) return null;
    if (Array.isArray(v)) {
      const list = [];
      for (const b of v.slice(0, 500)) {
        if (!b || typeof b !== "object") return null;
        const x = Number((b as any).x);
        const y = Number((b as any).y);
        if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= MapRoom3.WIDTH || y >= MapRoom3.HEIGHT) return null;
        list.push({ x, y, n: String((b as any).n ?? "").slice(0, 40) });
      }
      out[k] = list;
    } else if (typeof v === "number" || typeof v === "string") {
      out[k] = typeof v === "string" ? v.slice(0, 16) : v;
    } else return null;
  }
  return out;
};

export const mr3Bookmarks = async (userid: number): Promise<Record<string, unknown>> => {
  await ensureMr3Columns();
  const rows = await postgres.em.getConnection().execute(`SELECT io_mr3_bookmarks AS b FROM bym."user" WHERE userid = ?`, [userid]);
  const b = rows[0]?.b;
  return b && typeof b === "object" ? b : {};
};

export const saveMr3Bookmarks = async (userid: number, raw: string): Promise<void> => {
  if (typeof raw !== "string" || raw.length > MAX_BOOKMARK_BYTES) throw mr3Refusal("Too many bookmarks.", Status.BAD_REQUEST);
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw mr3Refusal("Those bookmarks aren't valid.", Status.BAD_REQUEST);
  }
  const clean = cleanBookmarks(parsed);
  if (!clean) throw mr3Refusal("Those bookmarks aren't valid.", Status.BAD_REQUEST);
  await ensureMr3Columns();
  await postgres.em.getConnection().execute(`UPDATE bym."user" SET io_mr3_bookmarks = ?::jsonb WHERE userid = ?`, [JSON.stringify(clean), userid]);
};

/** Alliances' tags by id (the game's tag rules: tagOf), for Map Room 3's names. */
export const mr3AllianceTags = async (ids: number[]): Promise<Map<number, string>> => {
  const out = new Map<number, string>();
  const want = [...new Set(ids.filter((n) => n > 0))];
  if (!want.length) return out;
  const rows = await postgres.em.getConnection().execute<{ id: number; name: string; tag: string | null }[]>(
    `SELECT id, name, tag FROM bym.alliance WHERE id IN (${want.map(() => "?").join(",")})`, want);
  for (const r of rows) out.set(Number(r.id), tagOf({ name: String(r.name ?? ""), tag: r.tag }));
  return out;
};

// ---- what resource cells give ---------------------------------------------------------------------------------------

export interface Mr3Economy {
  /** Of each of bone, coal and sulfur an hour (magma: magmaShare of it). */
  perHour: number;
  /** Storage added to each resource. */
  storage: number;
  cells: number;
}

/** What the player's resource cells give (IO_MR3_ECONOMY), from their holdings: every cell in full (17 December). */
export const mr3Economy = (holdings: Mr3Holding[]): Mr3Economy => {
  const cells = holdings.filter((h) => h.type === EnumYardType.RESOURCE);
  const perHour = cells.reduce((n, h) => n + (IO_MR3_ECONOMY.perHour[h.level] ?? 0), 0);
  const storage = cells.reduce((n, h) => n + (IO_MR3_ECONOMY.storage[h.level] ?? 0), 0);
  return { perHour, storage, cells: cells.length };
};

/** The extra storage a player's resource cells give (the cheat detector's ceiling: anticheat/saveChecks.ts). */
export const mr3StorageOf = async (userid: number): Promise<number> => {
  try {
    const rows = await postgres.em.getConnection().execute<{ worldid: string | null }[]>(`SELECT worldid FROM bym.save WHERE userid = ? AND type = 'main' LIMIT 1`, [userid]);
    const worldid = rows[0]?.worldid;
    return worldid ? mr3Economy(await mr3Holdings(userid, worldid)).storage : 0;
  } catch {
    return 1_000_000_000;
  }
};

/**
 * The owner's main yard loads (baseLoad, build): what their resource cells made since the last time goes into its
 * resources; the first time, the clock only starts. (17 December, the user's: "autobank should not exceed the storage
 * limits of the player": each resource filled up to the yard's storage (what the game last saved as its capacity,
 * resources.r1max..., which counts these cells' storage, never past anticheat's storageCeiling), and no further; what is
 * already over it is left as it is.) Returns what the game is told (io_mr3: the hourly rate and the storage it adds),
 * or null with no resource cells.
 */
export const ioMr3Bank = async (user: User, save: Save): Promise<Mr3Economy | null> => {
  if (!save.worldid) return null;
  const eco = mr3Economy(await mr3Holdings(user.userid, save.worldid));
  const key = `mr3:bank:${user.userid}`;
  const now = getCurrentDateTime();
  // (16 December, loop 5, the critics': the clock taken in one step, so two loads at once can't both be paid the same hours)
  const last = Number(await redis.getset(key, String(now))) || 0;
  if (!eco.cells) return null;
  if (last > 0 && eco.perHour > 0) {
    const hours = Math.max(0, now - last) / 3600;
    const each = Math.floor(eco.perHour * hours);
    const magma = Math.floor(each * IO_MR3_ECONOMY.magmaShare);
    if (each > 0) {
      const res = (save.resources ?? {}) as Record<string, number>;
      const ceiling = await storageCeiling(user.userid).catch(() => Infinity);
      let changed = false;
      for (const k of ["r1", "r2", "r3", "r4"]) {
        const have = Number(res[k]) || 0;
        const saved = Number(res[`${k}max`]) || 0;
        const cap = Math.min(saved > 0 ? saved : ceiling, ceiling);
        const want = have + (k === "r4" ? magma : each);
        const next = Math.max(have, Math.min(want, cap));
        if (next !== have) {
          res[k] = next;
          changed = true;
        }
      }
      if (changed) {
        save.resources = res as typeof save.resources;
        postgres.em.persist(save);
        await postgres.em.flush();
      }
    }
  }
  return eco;
};

/** The panel's player card: the Map Room 3 home and holdings. */
export const mr3Card = async (userid: number, worldid: string | null | undefined) => {
  if (!worldid) return null;
  const home = await findMr3Home(userid, worldid);
  const holdings = await mr3Holdings(userid, worldid);
  const eco = mr3Economy(holdings);
  return {
    home: home ? [home.x, home.y] : null,
    resource: holdings.filter((h) => h.type === EnumYardType.RESOURCE).length,
    stronghold: holdings.filter((h) => h.type === EnumYardType.STRONGHOLD).length,
    perHour: eco.perHour,
    storage: eco.storage,
    moveWait: await mr3MoveWait(userid),
  };
};

/** The panel's status: the switch, and how many players have a home there. */
export const mr3Status = async () => {
  const rows = await postgres.em.getConnection().execute<{ n: string }[]>(
    `SELECT count(*)::int AS n FROM bym.world_map_cell WHERE map_version = 3 AND base_type = ? AND uid > 0`, [EnumYardType.PLAYER]);
  return { public: await mr3Public(), opensAt: MR3_OPENS_AT, homes: Number(rows[0]?.n) || 0 };
};

/**
 * Inferno-only (17 December: the map is 400 x 400 now, a quarter of it lava pools and spire walls): a Map Room 3 home that
 * the new map puts in a lava pool or lake or a spire wall moves to a free place (as an admin's move: no wait started).
 * Run at the server's start; nothing for homes on open ground.
 */
export const mr3RehomeFromDeadGround = async (): Promise<number> => {
  if (!infernoOnlyConfig.enabled) return 0;
  return RequestContext.create(postgres.orm.em, async () => {
    const homes = await postgres.em.find(WorldMapCell, { map_version: MapRoomVersion.V3, base_type: EnumYardType.PLAYER, uid: { $gt: 0 } });
    let moved = 0;
    for (const home of homes) {
      if (!isDeadCell(getGeneratedCells().get(cellKey(home.x, home.y)))) continue;
      const user = await postgres.em.findOne(User, { userid: home.uid }, { populate: ["save"] });
      if (!user?.save) continue;
      try {
        await moveMr3Home(user, user.save, true);
        moved++;
      } catch (err) {
        logger.error(`Map Room 3: could not move a home off the dead ground: ${err}`);
      }
    }
    return moved;
  });
};

// ---- the strongholds and defenders a player holds (17 December, admintester's #161) ------------------------------

/**
 * admintester's #161: "add two more bars under this to show the strongholds and outpost defenders, the menu for those
 * should be about the same as the menu for the outposts": how many of each the player holds on Map Room 3, for the two
 * counters under the Outposts one (playerFlags' io_mr3_held, for those who have Map Room 3).
 */
export const mr3HeldCounts = async (userid: number): Promise<{ s: number; r: number; d: number }> => {
  const rows = await postgres.em.getConnection().execute<{ base_type: number; n: string | number }[]>(
    `SELECT base_type, count(*) AS n FROM bym.world_map_cell WHERE uid = ? AND map_version = ? AND base_type IN (?, ?, ?) GROUP BY base_type`,
    [userid, MapRoomVersion.V3, EnumYardType.RESOURCE, EnumYardType.STRONGHOLD, EnumYardType.FORTIFICATION],
  );
  const of = (t: number) => Number(rows.find((r) => Number(r.base_type) === t)?.n) || 0;
  return { s: of(EnumYardType.STRONGHOLD), r: of(EnumYardType.RESOURCE), d: of(EnumYardType.FORTIFICATION) };
};

export interface Mr3HeldRow {
  x: number;
  y: number;
  baseid: string;
  level: number;
  damage: number;
  /** The tribe whose place it was (or whose place it guards): Hellionnaire ... Beelzenaut, or Moloch. */
  tribe: string;
  /** A stronghold's reach, in cells. */
  range?: number;
  /** A resource outpost's bone, coal and sulfur an hour (each). */
  perHour?: number;
  /** (admintester's #166) a place's defenders the player holds too, of its 3 (each +100% to its towers). */
  defenders?: number;
  /** A defender's place: where, what, how high, and whether it is the player's too (then it guards it: +100%). */
  guards?: { x: number; y: number; type: number; level: number; mine: boolean } | null;
}

/**
 * The list behind a counter: the player's strongholds ("s"), resource outposts ("r") or defenders ("d") on Map Room 3.
 * (17 December, late, admintester's #165, "Switch out defenders for resource outposts": the counters are strongholds
 * and resource outposts; the defenders' list stays for the server's own use.)
 */
export const mr3HeldList = async (userid: number, kind: "s" | "r" | "d"): Promise<Mr3HeldRow[]> => {
  const type = kind === "s" ? EnumYardType.STRONGHOLD : kind === "r" ? EnumYardType.RESOURCE : EnumYardType.FORTIFICATION;
  const cells = await postgres.em.find(WorldMapCell, { uid: userid, map_version: MapRoomVersion.V3, base_type: type });
  if (!cells.length) return [];
  const saves = await postgres.em.find(Save, { baseid: { $in: cells.map((c) => c.baseid).filter((b) => !!b) } }, { fields: ["baseid", "level", "damage"] as never });
  const byId = new Map(saves.map((s) => [String(s.baseid), s]));
  const { MR3_TRIBE_NAMES } = await import("./mr3Layouts.js");
  const tribeName = (x: number, y: number) => {
    const t = mr3CellTribe(x, y);
    return t.moloch ? "Moloch" : (MR3_TRIBE_NAMES[t.index] ?? "");
  };
  const gen = getGeneratedCells();
  // (a defender's place, whose it is now; a place's defenders, whose they are)
  const places = kind === "d" ? cells.map((c) => gen.get(cellKey(c.x, c.y))?.of).filter((k): k is number => k !== undefined) : [];
  const placeCells = places.length
    ? await postgres.em.find(WorldMapCell, { world: cells[0].world, map_version: MapRoomVersion.V3, $or: places.map((k) => ({ x: k >> 16, y: k & 0xffff })) })
    : [];
  const holderAt = new Map(placeCells.map((p) => [cellKey(p.x, p.y), p.uid]));
  const mineDefenders = kind !== "d"
    ? new Set(
        (await postgres.em.find(WorldMapCell, { uid: userid, world: cells[0].world, map_version: MapRoomVersion.V3, base_type: EnumYardType.FORTIFICATION }, { fields: ["x", "y"] as never })).map((d) => cellKey(d.x, d.y)),
      )
    : null;
  return cells
    .map((c) => {
      const save = byId.get(String(c.baseid));
      const g = gen.get(cellKey(c.x, c.y));
      const row: Mr3HeldRow = {
        x: c.x,
        y: c.y,
        baseid: String(c.baseid),
        level: Number(save?.level) || g?.level || (kind !== "d" ? calculateStructureLevel(c.x, c.y, type) : 0),
        damage: Math.max(0, Math.min(100, Number(save?.damage) || 0)),
        tribe: tribeName(c.x, c.y),
      };
      if (kind === "s") row.range = STRUCTURE_RANGE[EnumYardType.STRONGHOLD]?.[row.level] ?? 0;
      if (kind === "r") row.perHour = IO_MR3_ECONOMY.perHour[row.level] ?? 0;
      if (mineDefenders) row.defenders = getDefenderCoords(c.x, c.y, type).filter(([dx, dy]) => mineDefenders.has(cellKey(dx, dy))).length;
      if (kind === "d") {
        const k = g?.of;
        const p = k !== undefined ? gen.get(k) : undefined;
        row.guards = k !== undefined && p
          ? { x: k >> 16, y: k & 0xffff, type: Number(p.type) || 0, level: Number(p.level) || calculateStructureLevel(k >> 16, k & 0xffff, Number(p.type) as EnumYardType), mine: holderAt.get(k) === userid }
          : null;
      }
      return row;
    })
    .sort((a, b) => a.y - b.y || a.x - b.x);
};
