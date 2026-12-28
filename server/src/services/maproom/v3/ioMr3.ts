import { mr3WildEvict } from "./mr3Wild.js";
import { packingBonus, storageCeiling, storageFloor } from "../../anticheat/saveChecks.js";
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
import { withYardLock } from "../yardLock.js";
import { isAttackActive } from "../../base/isAttackActive.js";
import { placeDamage, repairsDoneBy } from "./mr3Repair.js";
import { mr3HatchStrongholds } from "./mr3Hatch.js";
import { harvestRuns, harvestSeconds, mr3Perks, type Mr3Perks } from "./mr3Powerups.js";
import { getCurrentDateTime } from "../../../utils/getCurrentDateTime.js";
import { generateBaseId } from "../../../utils/generateBaseId.js";
import { isTestMode } from "../../admin/testMode.js";
import { addToPlayerLog, logPlayerAction } from "../../user/playerLog.js";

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
/**
 * Inferno-only (19 December, the pre-launch list's #28 and #32): a free cell for a home near (x, y): the nearest ring
 * from `minR` out to `maxR` cells that has one (a cell picked at random within it), keeping every rule of a home's
 * place (free ground, not a lava lake or spire, MIN_PLAYER_DISTANCE from the other homes); null when none is.
 */
const nearPlace = (ok: (x: number, y: number) => boolean, cx: number, cy: number, minR: number, maxR: number, spread = false): { x: number; y: number } | null => {
  const W = MapRoom3.WIDTH;
  const H = MapRoom3.HEIGHT;
  const all: { x: number; y: number }[] = [];
  for (let r = Math.max(1, minR); r <= maxR; r++) {
    const ring: { x: number; y: number }[] = [];
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r - 1; dx <= r + 1; dx++) {
        const x = (((cx + dx) % W) + W) % W;
        const y = (((cy + dy) % H) + H) % H;
        if (getHexDistance(cx, cy, cx + dx, cy + dy) !== r) continue;
        if (ok(x, y)) ring.push({ x, y });
      }
    }
    // (spread, a first home's 15 to 25 cells: any free cell of all the rings, not the nearest ring's)
    if (spread) {
      all.push(...ring);
      continue;
    }
    if (ring.length) return ring[Math.floor(Math.random() * ring.length)];
  }
  return all.length ? all[Math.floor(Math.random() * all.length)] : null;
};

/**
 * Where a new home goes: `near` (a move next to a chosen place or player, the player's choice) comes first; then, for
 * a first home only (19 December, the user's), near an alliance mate, or near a random player once more than 20 are on
 * the map (homeAnchors); otherwise, and for every relocation "somewhere new", anywhere at random.
 */
/**
 * Inferno-only (19 December, the overnight hunt's performance report: "the opening rush: first-time MR3 homes are placed
 * one at a time per world; ~200 at once takes 19 s"): each placement read every home and every Map Room 3 cell of the
 * world and tested each candidate against every home. Now the world's cells are kept a few seconds between the
 * placements of a rush (each new home added as it is placed; placeHome checks the cell itself before writing), and the
 * homes are bucketed by area so a candidate is tested against the homes near it only.
 */
type HomeIndex = { at: number; homes: { x: number; y: number; uid: number }[]; byKey: Map<number, { base_type: number; uid: number }> };
const homeIndexes = new Map<string, HomeIndex>();
const HOME_INDEX_MS = 3000;

const homeIndex = async (worldid: string): Promise<HomeIndex> => {
  const kept = homeIndexes.get(worldid);
  if (kept && Date.now() - kept.at < HOME_INDEX_MS) return kept;
  const em = postgres.em.fork();
  const taken = await em.find(WorldMapCell, { world: worldid, map_version: MapRoomVersion.V3 }, { fields: ["x", "y", "base_type", "uid"] });
  const index: HomeIndex = {
    at: Date.now(),
    homes: taken.filter((c) => c.base_type === EnumYardType.PLAYER && Number(c.uid) > 0).map((c) => ({ x: c.x, y: c.y, uid: Number(c.uid) })),
    byKey: new Map(taken.map((c) => [cellKey(c.x, c.y), { base_type: c.base_type, uid: Number(c.uid) || 0 }])),
  };
  homeIndexes.set(worldid, index);
  if (homeIndexes.size > 50) for (const [k, v] of homeIndexes) if (Date.now() - v.at > HOME_INDEX_MS) homeIndexes.delete(k);
  return index;
};

/** A home just placed (or moved) noted in the world's kept index, so the rush's next placement sees it. */
const noteHome = (worldid: string, uid: number, x: number, y: number, from: { x: number; y: number } | null = null) => {
  const index = homeIndexes.get(worldid);
  if (!index) return;
  index.homes = index.homes.filter((h) => h.uid !== uid);
  if (from) index.byKey.delete(cellKey(from.x, from.y));
  index.homes.push({ x, y, uid });
  index.byKey.set(cellKey(x, y), { base_type: EnumYardType.PLAYER, uid });
};

/** "No home closer than MIN_PLAYER_DISTANCE": the homes bucketed by area (the map wrapping round). */
const homeSpacing = (homes: { x: number; y: number }[]) => {
  const B = MIN_PLAYER_DISTANCE;
  const nx = Math.ceil(MapRoom3.WIDTH / B);
  const ny = Math.ceil(MapRoom3.HEIGHT / B);
  const buckets = new Map<number, { x: number; y: number }[]>();
  for (const h of homes) {
    const k = Math.floor(h.y / B) * nx + Math.floor(h.x / B);
    const list = buckets.get(k);
    if (list) list.push(h);
    else buckets.set(k, [h]);
  }
  return (x: number, y: number): boolean => {
    const bx = Math.floor(x / B);
    const by = Math.floor(y / B);
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const list = buckets.get((((by + dy) % ny) + ny) % ny * nx + ((((bx + dx) % nx) + nx) % nx));
        if (list && list.some((h) => getHexDistance(h.x, h.y, x, y) < MIN_PLAYER_DISTANCE)) return false;
      }
    }
    return true;
  };
};

/** (19 December, the user's) a first home near an alliance mate or another player: this many cells off, at least... */
export const MR3_SPAWN_NEAR_MIN = 15;
/** ...and at most. */
export const MR3_SPAWN_NEAR_MAX = 25;
/** (the user's) with no alliance mate on the map, a first home goes near another player once there are more than this. */
export const MR3_SPAWN_CROWD = 20;

/**
 * Inferno-only (19 December, the user's rules for a first home):
 *  - an alliance mate on the map: 15 to 25 cells from one of them;
 *  - none: fewer than 20 players on the map (or exactly 20), anywhere at random; more than 20, 15 to 25 cells from a
 *    player picked at random;
 *  - no free cell there: anywhere at random.
 * The homes these rules may start from (empty: at random).
 */
const homeAnchors = async (em: ReturnType<typeof postgres.em.fork>, userid: number, homes: { x: number; y: number; uid: number }[]) => {
  try {
    const me = await em.findOne(User, { userid }, { fields: ["alliance_id"] as never });
    const aid = Number(me?.alliance_id) || 0;
    if (aid > 0) {
      const mates = new Set((await em.find(User, { alliance_id: aid, userid: { $ne: userid } }, { fields: ["userid"] as never })).map((u) => u.userid));
      const near = homes.filter((h) => mates.has(h.uid));
      if (near.length) return near;
    }
  } catch (err) {
    logger.warn(`MR3 home: no alliance anchors for ${userid}: ${err}`);
  }
  return homes.length > MR3_SPAWN_CROWD ? [...homes] : [];
};

const findHomePlace = async (
  worldid: string,
  notUser: number,
  near: { x: number; y: number; maxR?: number } | null = null,
  firstHome = false,
): Promise<{ x: number; y: number }> => {
  const em = postgres.em.fork();
  const index = await homeIndex(worldid);
  const homes = index.homes.filter((h) => h.uid !== notUser);
  const byKey = index.byKey;
  // (17 December: the map wraps round, so it has no edge to keep off: anywhere on it)
  const W = MapRoom3.WIDTH;
  const H = MapRoom3.HEIGHT;
  const spaced = homeSpacing(homes);
  const ok = (x: number, y: number) => freeForHome(byKey.get(cellKey(x, y)), x, y) && spaced(x, y);
  if (near) {
    const spot = nearPlace(ok, near.x, near.y, 1, near.maxR ?? 30);
    if (spot) return spot;
    throw mr3Refusal("There's no free place near there for your home. Try somewhere else.");
  }
  // (19 December, the user's: a first home only; a relocation "somewhere new" (or an admin's move) is always at random)
  if (firstHome && infernoOnlyConfig.enabled && homes.length) {
    const anchors = await homeAnchors(em, notUser, homes);
    // (anchors in a random order, each tried once: the first that has a free cell 15 to 25 cells off)
    for (const a of anchors.sort(() => Math.random() - 0.5).slice(0, 12)) {
      const spot = nearPlace(ok, a.x, a.y, MR3_SPAWN_NEAR_MIN, MR3_SPAWN_NEAR_MAX, true);
      if (spot) return spot;
    }
  }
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
const homeQueues = new Map<string, Promise<void>>();

const withWorldHomeLock = async <T>(worldid: string, fn: () => Promise<T>): Promise<T> => {
  // (the overnight hunt: this server's own placements on a world wait their turn in line, without polling Redis every
  // 100 ms and giving up after 20 s at the opening's rush; the Redis lock stays for another server process)
  const before = homeQueues.get(worldid) ?? Promise.resolve();
  let done: () => void = () => undefined;
  const mine = new Promise<void>((r) => (done = r));
  const tail = before.then(() => mine);
  homeQueues.set(worldid, tail);
  await before;
  try {
    return await withWorldHomeRedisLock(worldid, fn);
  } finally {
    done();
    if (homeQueues.get(worldid) === tail) homeQueues.delete(worldid);
  }
};

const withWorldHomeRedisLock = async <T>(worldid: string, fn: () => Promise<T>): Promise<T> => {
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

class HomeSpotTaken extends Error {}

/** Writes a home cell at x, y (a tribe outpost there, and its yard, give way). */
const placeHome = async (user: User, save: Save, x: number, y: number): Promise<WorldMapCell> => {
  const em = postgres.em;
  const old = await em.find(WorldMapCell, { world: save.worldid!, map_version: MapRoomVersion.V3, x, y }, { populate: ["save"] });
  // (the overnight hunt: the world's index may be a few seconds old: a cell someone holds now is never given way)
  if (old.some((c) => Number(c.uid) > 0 && Number(c.uid) !== user.userid)) {
    homeIndexes.delete(save.worldid!);
    throw new HomeSpotTaken();
  }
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
  noteHome(save.worldid!, user.userid, x, y);
  return home;
};

/** A home placed: a spot found, written (a spot taken meanwhile: found again from fresh data, a few times). */
const placeNewHome = async (user: User, save: Save): Promise<WorldMapCell> => {
  for (let i = 0; ; i++) {
    const { x, y } = await findHomePlace(save.worldid!, user.userid, null, true);
    try {
      return await placeHome(user, save, x, y);
    } catch (e) {
      if (!(e instanceof HomeSpotTaken) || i >= 3) throw e;
    }
  }
};

/**
 * The player's Map Room 3 home, made the first time they open it (the user's #9). Not for a yard that isn't on Map
 * Room 2 yet (no world).
 */
const homesMaking = new Map<number, Promise<WorldMapCell>>();

export const mr3Home = async (user: User, save: Save): Promise<WorldMapCell> => {
  if (!save.worldid) throw mr3Refusal("Your yard is not on the map yet.");
  const found = await findMr3Home(user.userid, save.worldid);
  if (found) return found;
  // (the overnight hunt: the game's two first requests (the header and the cells) come together: the second waits for
  // the first's home on this server, not by asking the database every 250 ms, 30 times a player at the opening)
  const making = homesMaking.get(user.userid);
  if (making) return making;
  const mine = mr3HomeMake(user, save);
  homesMaking.set(user.userid, mine);
  try {
    return await mine;
  } finally {
    if (homesMaking.get(user.userid) === mine) homesMaking.delete(user.userid);
  }
};

const mr3HomeMake = async (user: User, save: Save): Promise<WorldMapCell> => {
  if (!save.worldid) throw mr3Refusal("Your yard is not on the map yet.");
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
      return await placeNewHome(user, save);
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
/**
 * How a move goes (19 December): `near` a place (x, y) to land beside (#28: an alliance member's home; #32: one of the
 * player's own places), and `keep` the places held (#32's paid move; else they all go back to the wild, as Relocate).
 */
export interface Mr3MoveHow {
  near?: { x: number; y: number; maxR?: number } | null;
  keep?: boolean;
}

/** (#32) A paid move next to one of the player's own places costs this much of each resource (the user's: 30M each). */
export const MR3_MOVE_NEAR_OWN_PRICE = 30_000_000;

export const moveMr3Home = async (user: User, save: Save, byAdmin = false, how: Mr3MoveHow = {}): Promise<WorldMapCell> => {
  if (!save.worldid) throw mr3Refusal("Your yard is not on the map yet.");
  if (!byAdmin && isAttackActive(save)) throw mr3Refusal("Your yard is being attacked: try again once it's over.");
  // (19 December, the pre-launch list's #19: not in the admin's test mode, as Map Room 2's Relocate; and not while one of
  // the places it would let go is being attacked: that attack's saves and takeover would hit a place no longer there)
  if (!byAdmin && (await isTestMode(user).catch(() => false))) throw mr3Refusal("Not while you're in test mode.");
  if (!byAdmin && !how.keep) {
    const heldCells = await postgres.em.find(
      WorldMapCell,
      { uid: user.userid, world: save.worldid, map_version: MapRoomVersion.V3, base_type: { $in: [EnumYardType.RESOURCE, EnumYardType.STRONGHOLD, EnumYardType.FORTIFICATION] } },
      { fields: ["baseid"] as never },
    );
    const ids = heldCells.map((c) => c.baseid).filter((b): b is string => !!b);
    if (ids.length) {
      const busy = await postgres.em.find(Save, { baseid: { $in: ids } }, { fields: ["baseid", "attackid", "attacks"] as never });
      if (busy.some((b) => isAttackActive(b))) throw mr3Refusal("One of your places is being attacked: move once the attack is over.");
    }
  }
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
      // (the overnight hunt: a move reads the world fresh, not the opening rush's kept index: its old home goes first)
      homeIndexes.delete(worldid);
      const { x, y } = await findHomePlace(worldid, user.userid, how.near ?? null);
      // (17 December, admintester's #141: the player's own move is Map Room 3's Relocate, and costs what Map Room 2's
      // does there: every place held on Map Room 3 (resource outposts, strongholds, the defenders taken) goes back to the
      // wild; Map Room 2's outposts and the resources stay. What the resource outposts made so far is banked first.)
      let logId = 0;
      if (!byAdmin && !how.keep) {
        await ioMr3Bank(user, save).catch((err) => logger.warn(`MR3 relocate: no bank for ${user.userid}: ${err}`));
        // (19 December, the pre-launch list's #19: logged before anything goes, as Map Room 2's Relocate (QoL #494): the
        // old home and every place let go, with their yards kept, so an admin can see it and put it back)
        logId = await mr3LogMove(user, worldid, home);
        released = await mr3Release(user.userid, worldid, true);
      }
      postgres.em.remove(home);
      await postgres.em.flush();
      const moved = await placeHome(user, save, x, y);
      if (logId) await addToPlayerLog(logId, { newHome: [x, y], released });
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
 * Inferno-only (19 December, #19): a Map Room 3 Relocate written to the player's log (the panel's Actions) before it
 * happens: the world, the old home, every place held (where, what, level) and the yards of those places kept with it
 * (bym.player_log_save). Never stops the move (errors are only logged). The log row's id (0 when not written).
 */
const mr3LogMove = async (user: User, worldid: string, home: WorldMapCell): Promise<number> => {
  try {
    const held = await postgres.em.find(
      WorldMapCell,
      { uid: user.userid, world: worldid, map_version: MapRoomVersion.V3, base_type: { $in: [EnumYardType.RESOURCE, EnumYardType.STRONGHOLD, EnumYardType.FORTIFICATION] } },
      { populate: ["save"], fields: ["x", "y", "base_type", "baseid", "save.level"] as never },
    );
    const id = await logPlayerAction(user.userid, user.username, "mr3-relocate", {
      world: worldid,
      home: [home.x, home.y],
      places: held.map((c) => [c.x, c.y, c.base_type, Number(c.save?.level) || 0]),
    });
    const ids = held.map((c) => c.baseid).filter((b): b is string => !!b);
    if (id && ids.length) {
      await postgres.em
        .getConnection()
        .execute(`INSERT INTO bym.player_log_save (log_id, baseid, row) SELECT ?, s.baseid, to_jsonb(s) FROM bym.save s WHERE s.baseid IN (${ids.map(() => "?").join(",")}) AND s.userid = ?`, [id, ...ids, user.userid]);
    }
    return id;
  } catch (err) {
    logger.error(`MR3 relocate log for ${user.userid}: ${err}`);
    return 0;
  }
};

/**
 * Every place a player holds on Map Room 3 (resource outposts, strongholds, defenders) let go: its cell and its yard
 * removed, so the place is wild again (a fresh tribe yard there, as the map makes it). Returns how many.
 */
export const mr3Release = async (userid: number, worldid: string, refuseIfAttacked = false): Promise<number> => {
  const em = postgres.em;
  const cells = await em.find(WorldMapCell, {
    uid: userid,
    world: worldid,
    map_version: MapRoomVersion.V3,
    base_type: { $in: [EnumYardType.RESOURCE, EnumYardType.STRONGHOLD, EnumYardType.FORTIFICATION] },
  });
  if (!cells.length) return 0;
  const ids = cells.map((c) => c.baseid).filter((b) => !!b) as string[];
  // (the overnight hunt: under each place's yard lock, as attack loads take it (baseLoad): an attack loaded between a
  // move's check and its delete was charged, then found its yard gone; one waiting now loads the wild place instead)
  const locked = [...new Set(ids.map(String))].sort();
  const run = async (i: number): Promise<void> => {
    if (i < locked.length) return withYardLock(locked[i], () => run(i + 1));
    // (and checked again under the locks: an attack loaded on one of them meanwhile stops the move, nothing let go)
    if (ids.length) {
      const saves = await em.fork().find(Save, { baseid: { $in: ids }, userid }, { fields: ["baseid", "attackid", "attacks", "type", "savetime"] as never });
      if (refuseIfAttacked && saves.some((sv) => isAttackActive(sv))) throw mr3Refusal("One of your places is being attacked right now: move once the attack is over.");
      // (21 December: what its resource outposts made since the last banking kept for the next load, as for a place taken or
      // abandoned: a move to another world (mr3LeaveOldWorld) lost it. Relocate has banked it just before: nothing more)
      for (const h of await mr3Holdings(userid, worldid).catch(() => [] as Mr3Holding[]))
        if (h.type === EnumYardType.RESOURCE) await mr3SettleLoser(userid, h.level, h.since ?? 0).catch((e) => logger.error(`MR3 release settle: ${e}`));
      await em.nativeDelete(Save, { baseid: { $in: ids }, userid });
    }
    // (21 December: only those still the player's: one taken by another player while this waited for its lock was deleted
    // from under them, its yard left with no place on the map)
    await em.nativeDelete(WorldMapCell, { cellid: { $in: cells.map((c) => c.cellid) }, uid: userid });
  };
  await run(0);
  logger.info(`MR3 relocate: ${userid} let go of ${cells.length} place(s)`);
  return cells.length;
};

/** Inferno-only (19 December, #6): the Redis key holding who is attacking a wild Map Room 3 place right now. */
export const mr3AttackingKey = (baseid: string) => `mr3:attacking:${baseid}`;

/**
 * Inferno-only (19 December, the pre-launch list's #10): a player whose Map Room 2 yard went to another world (a move
 * that found the old world full) lets go of their Map Room 3 there too: their places back to the wild and their home
 * gone, not left behind on a world they can no longer see (still taking cells, no longer banking). Their next Map Room 3
 * opening makes a home on the new world. The count of places let go.
 */
export const mr3LeaveOldWorld = async (userid: number, oldWorld: string | null | undefined): Promise<number> => {
  if (!oldWorld) return 0;
  const released = await mr3Release(userid, oldWorld);
  await postgres.em.nativeDelete(WorldMapCell, { uid: userid, world: oldWorld, map_version: MapRoomVersion.V3, base_type: EnumYardType.PLAYER });
  logger.info(`MR3: ${userid} left world ${oldWorld} (${released} place(s) let go)`);
  return released;
};

/** The player's Map Room 3 home and places on a world: [has a home, places held] (#10: said before a move to another world). */
export const mr3HoldingsCount = async (userid: number, worldid: string | null | undefined): Promise<[boolean, number]> => {
  if (!worldid) return [false, 0];
  const cells = await postgres.em.find(WorldMapCell, { uid: userid, world: worldid, map_version: MapRoomVersion.V3 }, { fields: ["base_type"] });
  return [cells.some((c) => c.base_type === EnumYardType.PLAYER), cells.filter((c) => c.base_type !== EnumYardType.PLAYER).length];
};

/** Seconds left before the home may move again (0: now). */
export const mr3MoveWait = async (userid: number): Promise<number> => {
  const last = Number(await redis.get(`mr3:moved:${userid}`).catch(() => null)) || 0;
  // (19 December: and the once-a-minute limit's own wait (relocateLimit), which moveMr3Home checks first: the Relocate
  // panel said no wait while a move was still refused)
  const limit = await relocateWait("mr3", userid).catch(() => 0);
  return Math.max(limit, last ? Math.max(0, MR3_MOVE_COOLDOWN - (getCurrentDateTime() - last)) : 0);
};

// ---- holdings, range and the price of an attack --------------------------------------------------------------------

export interface Mr3Holding {
  x: number;
  y: number;
  baseid: string;
  type: number;
  level: number;
  /** (19 December, #18) when the player took it (epoch seconds; 0 unknown). */
  since?: number;
}

/** A held place's reach, `more` cells further with the alliance's Declare War (mr3Perks); a place without a reach has none. */
export const mr3PlaceReach = (type: number, level: number, more: number): number => {
  const range = STRUCTURE_RANGE[type]?.[level] ?? 0;
  return range > 0 ? range + more : 0;
};

/** The resource cells and strongholds a player holds on Map Room 3 (their cells there, with their yards' levels). */
export const mr3Holdings = async (userid: number, worldid: string): Promise<Mr3Holding[]> => {
  const cells = await postgres.em.find(
    WorldMapCell,
    { uid: userid, world: worldid, map_version: MapRoomVersion.V3, base_type: { $in: [EnumYardType.RESOURCE, EnumYardType.STRONGHOLD] } },
    { populate: ["save"], fields: ["x", "y", "baseid", "base_type", "save.level", "save.takeoverDate"] as never },
  );
  return cells.map((c) => {
    const taken = c.save?.takeoverDate ? new Date(c.save.takeoverDate as unknown as string).getTime() : 0;
    return { x: c.x, y: c.y, baseid: c.baseid, type: c.base_type, level: Number(c.save?.level) || 0, since: taken > 0 ? Math.floor(taken / 1000) : 0 };
  });
};

/**
 * Inferno-only (20 December, the user's: strongholds get compounds and incubators, "players can then build an army to
 * send into battle for however far that stronghold reaches"): the player's strongholds whose reach covers x, y, nearest
 * first. Their housed monsters join an attack there, beside the main yard's (as Map Room 2's outposts in range do); an
 * attack past every reach goes with the main yard's alone.
 */
export const mr3ArmyStrongholds = async (userid: number, worldid: string, x: number, y: number): Promise<(Mr3Holding & { d: number })[]> => {
  const { reach } = await mr3Perks(userid);
  return (await mr3Holdings(userid, worldid))
    .filter((h) => h.type === EnumYardType.STRONGHOLD)
    .map((h) => ({ ...h, d: getHexDistance(h.x, h.y, x, y) }))
    .filter((h) => h.d <= mr3PlaceReach(h.type, h.level, reach))
    .sort((a, b) => a.d - b.d);
};

/** (20 December) the strongholds whose armies an attack's load counted (their base ids), for its saves. */
export const mr3ArmyYardsKey = (userid: number, baseid: string | number) => `mr3:atkyards:${userid}:${baseid}`;

export const mr3ArmyYards = async (userid: number, baseid: string | number): Promise<string[]> => {
  try {
    const raw = await redis.get(mr3ArmyYardsKey(userid, baseid));
    const list = raw ? JSON.parse(String(raw)) : [];
    return Array.isArray(list) ? list.map(String) : [];
  } catch {
    return [];
  }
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
  // (27 December, the owner's: Improved Packing doesn't raise the price. The game's capacity is all of it times the
  // packing (BASE.CalcResources): without it here. A yard last saved before that change has only its own part times it:
  // then storageFloor, just under, is the storage without packing.)
  cap = Math.floor(cap / (await packingBonus(user.userid)));
  // (19 December, the overnight hunt: "one save with r1max=1 makes every far attack ~free": the game writes the
  // capacity it shows, and a lowered one priced far attacks at almost nothing. At least what the server itself knows the
  // yard holds: its silos and outposts, storageFloor.)
  cap = Math.max(cap, await storageFloor(user.userid));
  return Math.max(10_000, cap);
};

/** Each resource's price: the share of the storage, rounded up (`cost`: Conquest's three quarters of it). */
export const mr3PriceEach = (past: number, storage: number, cost: number = 1): number => Math.ceil((mr3PricePercent(past) / 100) * storage * cost);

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
/** (admintester's #214) the Shiny for an attack past reach: this many for each cell past it. */
export const MR3_SHINY_PER_CELL = 2;

export const mr3PriceShiny = (past: number, cost: number = 1): number => Math.ceil(past * MR3_SHINY_PER_CELL * cost);

export const mr3AttackPrice = async (user: User, save: Save, x: number, y: number, perks?: Mr3Perks): Promise<Mr3Price> => {
  const home = await mr3Home(user, save);
  // (22 December, the user's: the alliance's Declare War, 2 cells more reach everywhere; Conquest, a quarter off)
  const { reach, cost } = perks ?? (await mr3Perks(user.userid));
  let past = Math.max(0, getHexDistance(home.x, home.y, x, y) - PLAYER_RANGE - reach);
  for (const h of await mr3Holdings(user.userid, save.worldid!)) {
    const range = mr3PlaceReach(h.type, h.level, reach);
    past = Math.min(past, Math.max(0, getHexDistance(h.x, h.y, x, y) - range));
  }
  if (past <= 0) return { past: 0, each: 0, shiny: 0 };
  const hall = Math.min(hallLevel(save.buildingdata), ATTACK_COST_BY_HALL.length - 1);
  // (the Shiny as the original's: the user's "Dont make it cost 10x shiny, only 10x resources"; 18 December: "keep it
  // as it is")
  const base = past * ATTACK_COST_BY_HALL[hall];
  const storage = await mr3PriceStorage(user, save);
  // (19 December, admintester's #214: "shiny cost for out of range should always be the amount of cells * 2. So if its 60
  // cells out of range, 120 shiny.")
  void base;
  return { past, each: mr3PriceEach(past, storage, cost), shiny: mr3PriceShiny(past, cost), percent: mr3PricePercent(past) * cost, storage };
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
  if (!Number.isInteger(x) || !Number.isInteger(y) || x >= MapRoom3.WIDTH || y >= MapRoom3.HEIGHT || baseid !== generateBaseId(attacker.worldid, x, y, MapRoomVersion.V3))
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
/**
 * Map Room 3's bookmarks column (migration 20261216_Mr3), for a server whose migrations are run by hand. (19 December,
 * the pre-launch list's #38: at startup too, server.ts, so the first bookmark read doesn't wait for it.)
 */
export const ensureMr3Columns = async () => {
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
        // (the overnight hunt: cut by characters, not UTF-16 halves: an emoji cut in two made the save a 500)
        list.push({ x, y, n: Array.from(String((b as any).n ?? "").replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, "")).slice(0, 40).join("") });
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
/** Inferno-only (19 December, #18): what a player's places made before they lost them, waiting for their next load. */
export const mr3PendingKey = (userid: number) => `mr3:pending:${userid}`;

/**
 * Inferno-only (19 December, the pre-launch list's #18): what a resource outpost made for the player losing it, from
 * their last banking (or when they took it, if later) to now: kept for their next main-yard load (ioMr3Bank), not
 * written into their yard now (they may be playing: their next save would undo it). For takeoverCellMR3.
 */
export const mr3SettleLoser = async (userid: number, level: number, since: number): Promise<number> => {
  if (!(userid > 0)) return 0;
  const now = getCurrentDateTime();
  const last = Number(await redis.get(`mr3:bank:${userid}`).catch(() => null)) || 0;
  const start = Math.max(last, since || 0);
  if (!(last > 0) || !(start > 0) || start >= now) return 0;
  // (22 December, the user's: a quarter more for the hours the alliance's Harvest Moon ran)
  const each = Math.floor(((IO_MR3_ECONOMY.perHour[level] ?? 0) * harvestSeconds(await harvestRuns(userid), start, now)) / 3600);
  if (each > 0) await redis.send("INCRBY", [mr3PendingKey(userid), String(each)]).catch(() => 0);
  return each;
};

export const ioMr3Bank = async (user: User, save: Save): Promise<Mr3Economy | null> => {
  if (!save.worldid) return null;
  const holdings = await mr3Holdings(user.userid, save.worldid);
  const eco = mr3Economy(holdings);
  const key = `mr3:bank:${user.userid}`;
  const now = getCurrentDateTime();
  // (16 December, loop 5, the critics': the clock taken in one step, so two loads at once can't both be paid the same hours)
  const last = Number(await redis.getset(key, String(now))) || 0;
  // (19 December, #18: what places lost since made for the player before they went, kept for this load)
  const pending = Number(await redis.getdel(mr3PendingKey(user.userid)).catch(() => null)) || 0;
  if (!eco.cells && !pending) return null;
  if ((last > 0 && eco.perHour > 0) || pending > 0) {
    // (19 December, the pre-launch list's #18, "fix": each place pays for the time the player has held it, from their last
    // banking or from when they took it if later; all of them paid back to the last banking let a place taken a minute
    // ago pay for the hours before)
    let made = 0;
    if (last > 0) {
      // (22 December, the user's: a quarter more for the hours the alliance's Harvest Moon ran)
      const runs = await harvestRuns(user.userid);
      for (const h of holdings) {
        if (h.type !== EnumYardType.RESOURCE) continue;
        const from = Math.max(last, h.since || 0);
        if (from < now) made += ((IO_MR3_ECONOMY.perHour[h.level] ?? 0) * harvestSeconds(runs, from, now)) / 3600;
      }
    }
    const each = Math.floor(made) + pending;
    const magma = Math.floor(each * IO_MR3_ECONOMY.magmaShare);
    if (each > 0) {
      const res = (save.resources ?? {}) as Record<string, number>;
      const ceiling = await storageCeiling(user.userid).catch(() => Infinity);
      // (19 December, the overnight hunt: the yard's saved storage is the game's from its last save: a resource outpost
      // taken since (and the player gone to bed) wasn't in it, and most of the night's output was lost) at least what the
      // player's silos, outposts and Map Room 3 places store now (storageFloor)
      const floor = await storageFloor(user.userid).catch(() => 0);
      let changed = false;
      for (const k of ["r1", "r2", "r3", "r4"]) {
        const have = Number(res[k]) || 0;
        const saved = Number(res[`${k}max`]) || 0;
        const cap = Math.min(saved > 0 ? Math.max(saved, floor) : ceiling, ceiling);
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
  return eco.cells ? { ...eco, perHour: Math.floor(eco.perHour * (await mr3Perks(user.userid)).harvest) } : null;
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
  /** (19 December, #16) when its repairs are done (epoch seconds; absent: none under way). */
  repairUntil?: number;
  /** (#16) when its damage protection ends (epoch seconds; absent: none). */
  protectedUntil?: number;
  /** (#16) 1 while it is being attacked. */
  attacked?: number;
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
  // (19 December, #16: what tells its true damage (a place taken keeps its wrecked buildings), its repairs, its
  // protection and an attack on it)
  const saves = await postgres.em.find(
    Save,
    { baseid: { $in: cells.map((c) => c.baseid).filter((b) => !!b) } },
    { fields: ["baseid", "level", "damage", "destroyed", "buildingdata", "buildinghealthdata", "savetime", "protected", "attackid", "attacks"] as never },
  );
  // (22 December: with the alliance's Declare War and Harvest Moon, as they are on the map)
  const perks = await mr3Perks(userid);
  const now = getCurrentDateTime();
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
        damage: save ? placeDamage(save) : 0,
        tribe: tribeName(c.x, c.y),
      };
      if (save) {
        const until = repairsDoneBy(save);
        if (until > now && row.damage > 0) row.repairUntil = until;
        if (Number(save.protected) > now) row.protectedUntil = Number(save.protected);
        if (isAttackActive(save)) row.attacked = 1;
      }
      if (kind === "s") row.range = mr3PlaceReach(EnumYardType.STRONGHOLD, row.level, perks.reach);
      if (kind === "r") row.perHour = Math.floor((IO_MR3_ECONOMY.perHour[row.level] ?? 0) * perks.harvest);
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

// ---- the attack's plan: strongholds and the Catapult bought in range (21 December) ---------------------------------

/**
 * Inferno-only (21 December, the user's, from the attack-confirmation previews, "Build 9"): before an attack from Map Room
 * 3 the game shows its plan (worldmapv3/ioplan): what it costs, whether the Catapult is in range, and the armies of the
 * main yard and of each stronghold. And the player may pay to bring more in range:
 *  - the 3 closest of their strongholds whose reach doesn't cover the target: each priced as an attack past reach is
 *    (mr3PriceEach, MR3_SHINY_PER_CELL) on its own cells past its own reach; bought, its army goes too (flung first,
 *    as one in reach: baseLoad's noteMr3Army, ioarmy's `ext`);
 *  - the Catapult, when the attack is past reach (the far attack's no-catapult rule): half the attack's own price
 *    (resources and Shiny), the user's "catapult is half the price (shiny too)".
 * "Both should be charged": the attack's own price (as before: by the nearest reach of the main yard or any place held,
 * the user's "main yard charge matches the cheapest stronghold") and what is bought on top. All paid at once, in
 * resources (each of the four) or in Shiny, when the attack loads (baseModeAttack).
 */
export const MR3_BUY_REACH = 3;

export interface Mr3PlanPlace {
  baseid: string;
  x: number;
  y: number;
  level: number;
  /** cells from the target, its reach, and cells past it (0: in reach) */
  d: number;
  reach: number;
  over: number;
  /** in: its reach covers the target (goes free); buy: one of the 3 closest that don't (can be bought); far: neither */
  state: "in" | "buy" | "far";
  each: number;
  shiny: number;
  /** its housed monsters ({id: how many}) */
  housed: Record<string, number>;
}

export interface Mr3Plan {
  x: number;
  y: number;
  home: { x: number; y: number; d: number; reach: number };
  attack: Mr3Price;
  catapult: { inRange: boolean; each: number; shiny: number };
  strongholds: Mr3PlanPlace[];
  housed: Record<string, number>;
  /** (22 December) the alliance's Conquest running: the percent it took off every price here. */
  off?: number;
}

const housedOf = (monsters: unknown): Record<string, number> => {
  const h = monsters && typeof monsters === "object" ? (monsters as Record<string, unknown>).housed : null;
  const out: Record<string, number> = {};
  if (h && typeof h === "object") for (const [k, v] of Object.entries(h as Record<string, unknown>)) if ((Number(v) || 0) > 0) out[k] = Math.floor(Number(v));
  return out;
};

export const mr3AttackPlan = async (user: User, save: Save, x: number, y: number): Promise<Mr3Plan> => {
  const home = await mr3Home(user, save);
  const perks = await mr3Perks(user.userid);
  const attack = await mr3AttackPrice(user, save, x, y, perks);
  const holds = (await mr3Holdings(user.userid, save.worldid!)).filter((h) => h.type === EnumYardType.STRONGHOLD);
  // (21 December, suggestion #227: their incubators' queues hatched up to now first, as if each had been opened)
  if (holds.length) await mr3HatchStrongholds(user.userid, save.academy as Record<string, any>, holds.map((h) => String(h.baseid)));
  const saves = holds.length
    ? await postgres.em.fork().find(Save, { baseid: { $in: holds.map((h) => h.baseid) } } as never, { fields: ["baseid", "monsters"] as never })
    : [];
  const housedBy = new Map(saves.map((s) => [String(s.baseid), housedOf(s.monsters)]));
  let storage = attack.storage ?? 0;
  const places: Mr3PlanPlace[] = holds
    .map((h) => {
      const d = getHexDistance(h.x, h.y, x, y);
      const reach = mr3PlaceReach(h.type, h.level, perks.reach);
      return { baseid: String(h.baseid), x: h.x, y: h.y, level: h.level, d, reach, over: Math.max(0, d - reach), state: "far" as Mr3PlanPlace["state"], each: 0, shiny: 0, housed: housedBy.get(String(h.baseid)) ?? {} };
    })
    .sort((a, b) => a.d - b.d || a.baseid.localeCompare(b.baseid));
  let offered = 0;
  for (const p of places) {
    if (p.over === 0) p.state = "in";
    else if (offered < MR3_BUY_REACH) {
      offered++;
      p.state = "buy";
      if (!storage) storage = await mr3PriceStorage(user, save);
      p.each = mr3PriceEach(p.over, storage, perks.cost);
      p.shiny = mr3PriceShiny(p.over, perks.cost);
    }
  }
  const far = attack.past > 0;
  return {
    x,
    y,
    home: { x: home.x, y: home.y, d: getHexDistance(home.x, home.y, x, y), reach: PLAYER_RANGE + perks.reach },
    ...(perks.cost < 1 ? { off: Math.round((1 - perks.cost) * 100) } : {}),
    attack,
    catapult: { inRange: !far, each: far ? Math.ceil(attack.each / 2) : 0, shiny: far ? Math.ceil(attack.shiny / 2) : 0 },
    strongholds: places,
    housed: housedOf(save.monsters),
  };
};

/** What the plan costs with these strongholds (base ids, of those it offers) and the Catapult bought. */
export interface Mr3Charge {
  each: number;
  shiny: number;
  ext: string[];
  cat: boolean;
  /** (21 December) its parts: the attack itself, the Catapult ("cat") and each stronghold bought (its base id). */
  items: { id: string; each: number; shiny: number }[];
}

export const mr3PlanTotal = (plan: Mr3Plan, ext: string[], cat: boolean): Mr3Charge => {
  const want = [...new Set(ext.map(String))];
  const bought = plan.strongholds.filter((p) => p.state === "buy" && want.includes(p.baseid));
  if (bought.length !== want.length) throw mr3Refusal("That stronghold can't be brought in range any more: open the attack again to see why.");
  const catBought = cat && !plan.catapult.inRange;
  return {
    each: plan.attack.each + bought.reduce((t, p) => t + p.each, 0) + (catBought ? plan.catapult.each : 0),
    shiny: plan.attack.shiny + bought.reduce((t, p) => t + p.shiny, 0) + (catBought ? plan.catapult.shiny : 0),
    ext: bought.map((p) => p.baseid),
    cat: catBought,
    items: [
      { id: "attack", each: plan.attack.each, shiny: plan.attack.shiny },
      ...bought.map((p) => ({ id: p.baseid, each: p.each, shiny: p.shiny })),
      ...(catBought ? [{ id: "cat", each: plan.catapult.each, shiny: plan.catapult.shiny }] : []),
    ],
  };
};

/** (21 December) What an attack under way has paid for, by item (Mr3Charge.items), until it ends or its 7 minutes are up. */
export const mr3PaidKey = (userid: number, baseid: string | number) => `mr3:paid:${userid}:${baseid}`;

export const mr3PaidItems = async (userid: number, baseid: string | number): Promise<string[]> => {
  try {
    const v = JSON.parse(String((await redis.get(mr3PaidKey(userid, baseid))) ?? "null"));
    // (1: written before 21 December: the attack itself)
    return Array.isArray(v) ? v.map(String) : v ? ["attack"] : [];
  } catch {
    return [];
  }
};

/** What of a charge isn't paid yet. */
export const mr3Unpaid = (items: Mr3Charge["items"], paid: string[]): { each: number; shiny: number } => {
  const left = items.filter((i) => !paid.includes(i.id));
  return { each: left.reduce((t, i) => t + i.each, 0), shiny: left.reduce((t, i) => t + i.shiny, 0) };
};

/** What an attack's load bought ({ext: base ids, cat}), kept for its army and its saves until it ends. */
export const mr3BoughtKey = (userid: number, baseid: string | number) => `mr3:bought:${userid}:${baseid}`;

export const mr3Bought = async (userid: number, baseid: string | number): Promise<{ ext: string[]; cat: boolean }> => {
  try {
    const raw = await redis.get(mr3BoughtKey(userid, baseid));
    const v = raw ? JSON.parse(String(raw)) : null;
    return { ext: Array.isArray(v?.ext) ? v.ext.map(String) : [], cat: Boolean(v?.cat) };
  } catch {
    return { ext: [], cat: false };
  }
};
