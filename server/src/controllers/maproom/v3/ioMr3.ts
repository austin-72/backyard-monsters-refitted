import { mr3WildMoves } from "../../../services/maproom/v3/mr3Wild.js";
import { z } from "zod";
import type { KoaController } from "../../../utils/KoaController.js";
import { User } from "../../../database/models/user.model.js";
import { postgres } from "../../../server.js";
import { Status } from "../../../enums/StatusCodes.js";
import { MapRoom3 } from "../../../enums/MapRoom.js";
import { WorldMapCell } from "../../../database/models/worldmapcell.model.js";
import { MapRoomCell, MapRoomVersion } from "../../../enums/MapRoom.js";
import { userCell } from "../v2/cells/userCell.js";
import { EnumYardType } from "../../../enums/EnumYardType.js";
import { EnumBaseRelationship } from "../../../enums/EnumBaseRelationship.js";
import { getGeneratedCells } from "../../../services/maproom/v3/generateCells.js";
import { mr3CellTribe } from "../../../services/maproom/v3/mr3Tribes.js";
import { IO_MR3_ECONOMY, MR3_TAKEOVER_DAMAGE, STRUCTURE_RANGE } from "../../../config/MapRoom3Config.js";
import { cellRelationship, findRelationships } from "../../../services/alliance/relationships.js";
import { isMr3StructureWmid, mr3AllianceTags, mr3TribeWmid } from "../../../services/maproom/v3/ioMr3.js";
import { Save } from "../../../database/models/save.model.js";
import { tribeSaveV3 } from "../../../services/maproom/v3/tribeSaveV3.js";
import { mr3Repair } from "../../../services/maproom/v3/mr3Repair.js";
import { onDesignsChanged } from "../../../services/admin/designStore.js";
import { generateBaseId } from "../../../utils/generateBaseId.js";
import { calculateStructureLevel } from "../../../services/maproom/v3/calculateStructureLevel.js";
import { mr3HeldList, mr3AttackPrice, mr3Bookmarks, mr3Home, mr3MoveWait, mr3Public, mr3Refusal, saveMr3Bookmarks } from "../../../services/maproom/v3/ioMr3.js";

/**
 * Inferno-only Map Room 3 (services/maproom/v3/ioMr3.ts): what the game needs before it draws the map, in place of the
 * original's map header (bm/getnewmap, which answered only for players who had moved to Map Room 3): the map's size,
 * the home (made now if this is the first time), how long before it may move, and whether it is open to everyone.
 */
export const ioMr3Header: KoaController = async (ctx) => {
  const user: User = ctx.authUser;
  await postgres.em.populate(user, ["save"]);
  if (!user.save) throw mr3Refusal("No main yard.");
  const home = await mr3Home(user, user.save);
  ctx.status = Status.OK;
  ctx.body = {
    error: 0,
    width: MapRoom3.WIDTH,
    height: MapRoom3.HEIGHT,
    home: [home.x, home.y],
    movewait: await mr3MoveWait(user.userid),
    public: (await mr3Public()) ? 1 : 0,
    io_bookmarks: await mr3Bookmarks(user.userid),
    // (for places shared in chat: their world's short tag, as Map Room 2's: IoMapShare.Token3)
    world: user.save.worldid ?? "",
    // (16 December, loop 3: what the card tells: a resource place's yield an hour by level, and the damage that takes a
    // place over: baseSave's takeover)
    io_rules: { perHour: IO_MR3_ECONOMY.perHour, storage: IO_MR3_ECONOMY.storage, takeover: MR3_TAKEOVER_DAMAGE },
  };
};

/** Map Room 3's bookmarks saved (services/maproom/v3/ioMr3.ts: apart from Map Room 2's). */
export const ioMr3BookmarksCtl: KoaController = async (ctx) => {
  const user: User = ctx.authUser;
  await saveMr3Bookmarks(user.userid, String((ctx.request.body as any)?.bookmarks ?? ""));
  ctx.status = Status.OK;
  ctx.body = { error: 0 };
};

const PriceSchema = z.object({ x: z.coerce.number().int().min(0).max(1000), y: z.coerce.number().int().min(0).max(1000) });

/**
 * What an attack on a cell costs from where the player is (the server's own price, the one the attack is charged:
 * baseModeAttack), for the game's question before an attack out of reach.
 */
export const ioMr3PriceCtl: KoaController = async (ctx) => {
  const { x, y } = PriceSchema.parse(ctx.request.body);
  const user: User = ctx.authUser;
  await postgres.em.populate(user, ["save"]);
  if (!user.save) throw mr3Refusal("No main yard.");
  const price = await mr3AttackPrice(user, user.save, x, y);
  ctx.status = Status.OK;
  // (18 December: far: 16 cells or more past the nearest reach, out of range)
  // (18 December, second form: percent, the share of the storage, and the storage it was taken of)
  ctx.body = { error: 0, past: price.past, each: price.each, shiny: price.shiny, ...(price.far ? { far: 1 } : {}), ...(price.percent ? { percent: price.percent, storage: price.storage } : {}) };
};

/** The world's structures, as one byte a cell (the same for every world: generateCells), made once. */
let ioMinimapBase: Uint8Array | null = null;
/** (18 December, the user's: every stronghold's place and range, [x, y, range], for the far views' hover) */
let ioMinimapShr: number[][] | null = null;

const MINIMAP_CODE: Record<number, number> = {
  [EnumYardType.RESOURCE]: 1,
  [EnumYardType.STRONGHOLD]: 2,
  [EnumYardType.FORTIFICATION]: 3,
  [EnumYardType.OUTPOST]: 4,
};

/**
 * Inferno-only (16 December, the user's: "all of the QOL features that MR2 has in our MR3"): the whole map for the
 * minimap, one byte a cell, row by row (base64): 0 nothing, 1 a resource place, 2 a stronghold, 3 a defender, 4 a tribe
 * outpost, 5 a lava lake (8 a large pool's, 9 a spire wall's, 17 December), 6 a tribe yard of Moloch's, 7 a stronghold of Moloch's (17 December: mr3CellTribe); 40-43 a tribe yard of the
 * tribe 0-3 (18 December: the tribes' territories); then what players hold: 10 your home, 11 a place you hold, 12 your alliance's or a friendly one's, 13 a
 * hostile's, 14 a neutral's (a home's code + 10: 20-24 the same, for a player's home).
 */
/** Inferno-only (#16): how long the minimap's held places are kept for a world, as Map Room 2's snapshot. */
export const MINIMAP_TTL_MS = 300000;
const ioMinimapHeld = new Map<string, { at: number; cells: { x: number; y: number; uid: number; base_type: number }[]; owners: { userid: number; alliance_id?: number | null; username: string }[] }>();

/** Inferno-only: the minimap's held places read again at the next ask (Map Room 3's reset). */
export const mr3MinimapForget = (): void => ioMinimapHeld.clear();

export const ioMr3MinimapCtl: KoaController = async (ctx) => {
  const user: User = ctx.authUser;
  await postgres.em.populate(user, ["save"]);
  if (!user.save) throw mr3Refusal("No main yard.");
  const W = MapRoom3.WIDTH;
  const H = MapRoom3.HEIGHT;
  if (!ioMinimapBase) {
    const base = new Uint8Array(W * H);
    for (const c of getGeneratedCells().values()) {
      // (5: a lava lake's cell)
      // (17 December: 8 a large lava pool's cell, 9 a spire wall's: the game draws the pools from these, IoMr3Lava)
      let code = c.type !== undefined ? MINIMAP_CODE[c.type] : c.pool ? 8 : c.wall ? 9 : c.lake ? 5 : undefined;
      if ((code === 4 || code === 2) && mr3CellTribe(c.x, c.y).moloch) code = code === 4 ? 6 : 7;
      // (18 December, the tribes' territories: a tribe yard's tribe, 40-43, as the game colours it; it was (x + y) % 4)
      else if (code === 4) code = 40 + mr3CellTribe(c.x, c.y).index;
      if (code && c.x >= 0 && c.x < W && c.y >= 0 && c.y < H) base[c.y * W + c.x] = code;
    }
    ioMinimapBase = base;
  }
  // (18 December, the user's "When in low LOD in MR3 and hovering over a stronghold you do not own, show its range":
  // `shr`, each stronghold's place and range (its level's, STRUCTURE_RANGE): a stronghold keeps its level when held)
  if (!ioMinimapShr) {
    const shr: number[][] = [];
    for (const c of getGeneratedCells().values()) {
      if (c.type !== EnumYardType.STRONGHOLD || c.x < 0 || c.x >= W || c.y < 0 || c.y >= H) continue;
      shr.push([c.x, c.y, STRUCTURE_RANGE[EnumYardType.STRONGHOLD]?.[calculateStructureLevel(c.x, c.y, EnumYardType.STRONGHOLD)] ?? 0]);
    }
    ioMinimapShr = shr;
  }
  const map = Uint8Array.from(ioMinimapBase);
  // (17 December: the tribe yards that moved on this world (mr3Wild): where they stand, and the spots they left)
  const moves = mr3WildMoves(user.save.worldid ?? "");
  for (const [x, y] of moves.gone) map[y * W + x] = 0;
  for (const [x, y, moloch, tribe] of moves.at) map[y * W + x] = moloch ? 6 : 40 + (tribe & 3);
  // (18 December evening, the pre-launch list's #16, "for mr2 isnt it once per 5 minutes? copy that": as Map Room 2's
  // world snapshot, everyone's places and their holders read once per world every 5 minutes (MINIMAP_TTL_MS), not for
  // every player every 2 minutes; the player's own places always now)
  const worldKey = String(user.save.worldid ?? "");
  let snap = ioMinimapHeld.get(worldKey);
  if (!snap || Date.now() - snap.at >= MINIMAP_TTL_MS) {
    const all = await postgres.em.fork().find(
      WorldMapCell,
      { world: user.save.worldid, map_version: MapRoomVersion.V3, uid: { $gt: 0 }, destroyed_at: null },
      { fields: ["x", "y", "uid", "base_type"] }
    );
    const cells = all.map((c) => ({ x: c.x, y: c.y, uid: c.uid, base_type: c.base_type }));
    const ids = [...new Set(cells.map((c) => c.uid))];
    const users = ids.length ? await postgres.em.fork().find(User, { userid: { $in: ids } }, { fields: ["userid", "alliance_id", "username"] }) : [];
    snap = { at: Date.now(), cells, owners: users.map((u) => ({ userid: u.userid, alliance_id: u.alliance_id, username: u.username })) };
    ioMinimapHeld.set(worldKey, snap);
  }
  const mineNow = await postgres.em.find(
    WorldMapCell,
    { world: user.save.worldid, map_version: MapRoomVersion.V3, uid: user.userid, destroyed_at: null },
    { fields: ["x", "y", "uid", "base_type"] }
  );
  const mineKeys = new Set(mineNow.map((c) => c.y * W + c.x));
  const held = [
    ...snap.cells.filter((c) => c.uid !== user.userid && !mineKeys.has(c.y * W + c.x)),
    ...mineNow.map((c) => ({ x: c.x, y: c.y, uid: c.uid, base_type: c.base_type })),
  ];
  const ownerIds = new Set(held.map((c) => c.uid).filter((u) => u !== user.userid));
  const owners = snap.owners.filter((o) => ownerIds.has(o.userid));
  const allianceOf = new Map(owners.map((u) => [u.userid, Number(u.alliance_id) || 0]));
  const stances = await findRelationships(user.alliance_id, [...new Set([...allianceOf.values()].filter(Boolean))]);
  for (const c of held) {
    if (c.x < 0 || c.x >= W || c.y < 0 || c.y >= H) continue;
    let code: number;
    if (c.uid === user.userid) code = 11;
    else {
      const rel = cellRelationship(user.alliance_id, allianceOf.get(c.uid) ?? 0, stances);
      code = rel === EnumBaseRelationship.ALLY ? 12 : rel === EnumBaseRelationship.NEUTRAL ? 14 : 13;
    }
    if (c.base_type === EnumYardType.PLAYER) code = c.uid === user.userid ? 20 : code + 10;
    map[c.y * W + c.x] = code;
  }
  // (18 December, 72's #179: the far views told nothing about what they showed: as Map Room 2's, who holds each place:
  // `who` [x, y, holder, its kind (101 a home, 102 a resource outpost, 103 a stronghold, 104 a defender)] and `names`
  // { holder: [name, alliance tag] })
  const tags = await mr3AllianceTags([...new Set([...allianceOf.values(), Number(user.alliance_id) || 0])]);
  const names: Record<number, [string, string]> = { [user.userid]: [user.username, tags.get(Number(user.alliance_id) || 0) ?? ""] };
  for (const o of owners) names[o.userid] = [o.username, tags.get(Number(o.alliance_id) || 0) ?? ""];
  const who = held.filter((c) => c.x >= 0 && c.x < W && c.y >= 0 && c.y < H).map((c) => [c.x, c.y, c.uid, c.base_type]);
  ctx.status = Status.OK;
  ctx.body = { error: 0, width: W, height: H, map: Buffer.from(map).toString("base64"), who, names, shr: ioMinimapShr };
};

const FindSchema = z.object({ q: z.string().max(40).optional().default(""), alliance: z.coerce.number().int().optional().default(0) });

/**
 * Inferno-only (16 December, as Map Room 2's sidebar: Find a player, Alliance): the players with a Map Room 3 home on
 * this world whose name has `q` in it (at least 2 letters; 30 at most), or with `alliance` 1 the player's alliance's;
 * each with their alliance's tag, how the player stands with them (as the map's plates: 0 you, 2 ally or friendly,
 * 1 hostile, 3 neutral), their home and how many places they hold.
 */
export const ioMr3FindCtl: KoaController = async (ctx) => {
  const { q, alliance } = FindSchema.parse({ ...(ctx.request.query as object), ...((ctx.request.body as object) ?? {}) });
  const user: User = ctx.authUser;
  await postgres.em.populate(user, ["save"]);
  if (!user.save) throw mr3Refusal("No main yard.");
  const needle = q.trim().toLowerCase();
  if (!alliance && needle.length < 2) {
    ctx.status = Status.OK;
    ctx.body = { error: 0, players: [] };
    return;
  }
  if (alliance && !user.alliance_id) {
    ctx.status = Status.OK;
    ctx.body = { error: 0, players: [] };
    return;
  }
  const params: unknown[] = [String(user.save.worldid), MapRoomVersion.V3, EnumYardType.PLAYER];
  let where = "";
  if (alliance) {
    where = "u.alliance_id = ?";
    params.push(user.alliance_id);
  } else {
    where = "lower(u.username) LIKE ?";
    params.push("%" + needle.replace(/[%_\\]/g, (m) => "\\" + m) + "%");
  }
  const rows = await postgres.em.getConnection().execute<{ userid: number; username: string; alliance_id: number | null; x: number; y: number; held: string }[]>(
    `SELECT u.userid, u.username, u.alliance_id, h.x, h.y,
            (SELECT count(*) FROM bym.world_map_cell c WHERE c.world_id = h.world_id AND c.map_version = h.map_version AND c.uid = u.userid AND c.base_type <> h.base_type AND c.destroyed_at IS NULL) AS held
       FROM bym.world_map_cell h JOIN bym."user" u ON u.userid = h.uid
      WHERE h.world_id = ? AND h.map_version = ? AND h.base_type = ? AND h.uid > 0 AND h.destroyed_at IS NULL AND ${where}
      ORDER BY lower(u.username) LIMIT 30`,
    params
  );
  const allianceIds = [...new Set(rows.map((r) => Number(r.alliance_id) || 0).filter(Boolean))];
  const [tags, stances] = await Promise.all([mr3AllianceTags(allianceIds), findRelationships(user.alliance_id, allianceIds)]);
  ctx.status = Status.OK;
  ctx.body = {
    error: 0,
    players: rows.map((r) => {
      const a = Number(r.alliance_id) || 0;
      const rel = r.userid === user.userid ? 0 : cellRelationship(user.alliance_id, a, stances);
      return { id: r.userid, n: r.username, t: tags.get(a) ?? "", r: rel, x: r.x, y: r.y, h: Number(r.held) || 0 };
    }),
  };
};

/**
 * Inferno-only (16 December, the user's: "you cannot attack anything"): the army an attack from Map Room 3 has. The game
 * attacks from the main yard as Map Room 2 describes it (`home`, as Moloch's Gauntlet does: gauntletStatus): its housed
 * monsters and its flinger, and the attack's saves take the used monsters off it (BASE.getMR2MonsterUpdateSaveData).
 */
export const ioMr3ArmyCtl: KoaController = async (ctx) => {
  const user: User = ctx.authUser;
  await postgres.em.populate(user, ["save"]);
  const worldid = user.save?.worldid;
  const cell = worldid
    ? await postgres.em.findOne(
        WorldMapCell,
        { uid: user.userid, base_type: MapRoomCell.HOMECELL, world: worldid, map_version: MapRoomVersion.V2 },
        { populate: ["save"] }
      )
    : null;
  let home: Record<string, unknown> | null = null;
  if (cell) {
    ctx.state.lastSeen = new Map();
    const data = await userCell(ctx, cell as never, new Map());
    if (data) home = { ...data, x: cell.x, y: cell.y };
  }
  ctx.status = Status.OK;
  ctx.body = { error: 0, home };
};

const ArtSchema = z.object({ x: z.coerce.number().int().min(0).max(1000), y: z.coerce.number().int().min(0).max(1000) });

/** What ioMr3ArtCtl said of a place lately: its buildings change only when it is attacked or built in. */
const artCache = new Map<string, { at: number; art: number[][]; wmid: number }>();
// (17 December: a layout saved in the Designer's Map Room 3 tab changes what places are made as)
onDesignsChanged(() => artCache.clear());
const ART_TTL_MS = 10 * 60 * 1000;

/**
 * Inferno-only (17 December, the user's "loading/opening mr3 bases is incredibly slow"): the buildings of a Map Room 3
 * place's yard, each kind and level once ([type, level]), and its tribe's wmid, without the yard. The game asks for them
 * when a place is picked on the map (MapRoom3Window.ioPrefetchArt) and starts loading their pictures while the card is
 * read: a yard's Inferno buildings are pictures of their own, not in the game's art pack, a few MB a yard, and they
 * were all asked for only once the yard was on screen (its buildings came in one by one over seconds).
 */
export const ioMr3ArtCtl: KoaController = async (ctx) => {
  const { x, y } = ArtSchema.parse({ ...(ctx.request.query as object), ...((ctx.request.body as object) ?? {}) });
  const user: User = ctx.authUser;
  await postgres.em.populate(user, ["save"]);
  const worldid = user.save?.worldid;
  if (!worldid) throw mr3Refusal("No main yard.");
  const baseid = generateBaseId(worldid, x, y, MapRoomVersion.V3);
  const now = Date.now();
  const hit = artCache.get(baseid);
  if (hit && now - hit.at < ART_TTL_MS) {
    ctx.status = Status.OK;
    ctx.body = { error: 0, art: hit.art, wmid: hit.wmid };
    return;
  }
  const em = postgres.em.fork();
  // a player's home: their main yard; a place stored (attacked, held): its save; else the yard it would be made as
  const home = await em.findOne(WorldMapCell, { world: worldid, map_version: MapRoomVersion.V3, x, y, base_type: EnumYardType.PLAYER, uid: { $gt: 0 } }, { fields: ["uid"] });
  let buildings: Record<string, any> | null = null;
  let wmid = 0;
  if (home) {
    const main = await em.findOne(Save, { userid: home.uid, type: "main" }, { fields: ["buildingdata"] });
    buildings = (main?.buildingdata as Record<string, any>) ?? null;
  } else {
    const stored = await em.findOne(Save, { baseid }, { fields: ["buildingdata", "wmid", "baseid"], orderBy: { basesaveid: "asc" } });
    const save = stored ?? (await tribeSaveV3(baseid, worldid));
    buildings = (save?.buildingdata as Record<string, any>) ?? null;
    wmid = Number(save?.wmid) || 0;
    if (save && isMr3StructureWmid(wmid)) wmid = mr3TribeWmid(baseid);
  }
  const seen = new Set<string>();
  const art: number[][] = [];
  for (const b of Object.values(buildings ?? {})) {
    const t = Number(b?.t) || 0;
    const l = Math.max(1, Number(b?.l) || 1);
    if (!t || seen.has(t + ":" + l)) continue;
    seen.add(t + ":" + l);
    art.push([t, l]);
  }
  if (artCache.size > 4000) artCache.clear();
  artCache.set(baseid, { at: now, art, wmid });
  ctx.status = Status.OK;
  ctx.body = { error: 0, art, wmid };
};

const RepairSchema = z.object({
  x: z.coerce.number().int().min(0).max(1000),
  y: z.coerce.number().int().min(0).max(1000),
  how: z.enum(["ask", "repair", "now"]).optional().default("ask"),
});

/**
 * Inferno-only (17 December): a Map Room 3 place of one's own repaired (services/maproom/v3/mr3Repair.ts): `how` ask (its
 * damage, a repair under way, the time and the Shiny price), repair (whole after a while), now (whole now, for Shiny).
 */
export const ioMr3RepairCtl: KoaController = async (ctx) => {
  const { x, y, how } = RepairSchema.parse({ ...(ctx.request.query as object), ...((ctx.request.body as object) ?? {}) });
  const user: User = ctx.authUser;
  await postgres.em.populate(user, ["save"]);
  const state = await mr3Repair(user, x, y, how);
  ctx.status = Status.OK;
  ctx.body = { error: 0, ...state, now: Math.floor(Date.now() / 1000), credits: Number(user.save?.credits) || 0 };
};

/**
 * 17 December, admintester's #157: "this message should only ever show on your first time opening mr3 (unless it was
 * never dismissed)": the game asks this when its welcome is closed. It was kept as one of the game's stats
 * (io_mr3_intro) with the next save of the yard, but there is none while the map is open, and the yard loaded again
 * when the map is left gave the stats back without it: it showed again every time the game started. Kept here now.
 */
export const ioMr3IntroCtl: KoaController = async (ctx) => {
  const user: User = ctx.authUser;
  await postgres.em.populate(user, ["save"]);
  const save = user.save;
  if (save) {
    const stats = (save.stats ?? {}) as Record<string, unknown>;
    const other = { ...((stats.other as Record<string, unknown>) ?? {}), io_mr3_intro: 1 };
    save.stats = { ...stats, other } as typeof save.stats;
    await postgres.em.flush();
  }
  ctx.status = Status.OK;
  ctx.body = { error: 0 };
};

const HeldSchema = z.object({ kind: z.enum(["s", "r", "d"]) });

/** 17 December, admintester's #161 and #165: the strongholds ("s"), resource outposts ("r") or defenders ("d") the player holds on Map Room 3. */
export const ioMr3HeldCtl: KoaController = async (ctx) => {
  const { kind } = HeldSchema.parse({ ...(ctx.request.query as object), ...((ctx.request.body as object) ?? {}) });
  const user: User = ctx.authUser;
  ctx.status = Status.OK;
  ctx.body = { error: 0, kind, places: await mr3HeldList(user.userid, kind) };
};
