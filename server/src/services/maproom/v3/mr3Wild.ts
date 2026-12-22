import { postgres } from "../../../server.js";
import { logger } from "../../../utils/logger.js";
import { EnumYardType } from "../../../enums/EnumYardType.js";
import { MapRoom3, MapRoomVersion } from "../../../enums/MapRoom.js";
import { infernoOnlyConfig } from "../../../config/InfernoOnlyConfig.js";
import { generateBaseId } from "../../../utils/generateBaseId.js";
import { getGeneratedCells, cellKey, isDeadCell, type GeneratedCell } from "./generateCells.js";
import { getHexDistance } from "./getHexNeighborOffsets.js";
import { MR3_MOLOCH_INDEX, MR3_MOLOCH_TID, MR3_MOLOCH_WMID, mr3CellTribe, mr3Territory, type Mr3CellTribe } from "./mr3Tribes.js";
import { Tribes } from "../../../enums/Tribes.js";

/**
 * Inferno-only (17 December, the user's: "Make wild monsters respawn in MR3 12 hours after being destroyed, but at a new
 * spot on the map. When a wild monster yard is destroyed 90% plus, it stays on the map at that spot for 12 hours before
 * disappearing from that spot and spawning somewhere new on the map at 100% health (same tribe and level).")
 *
 * Map Room 3's wild tribe yards (the tribe outposts) are the generated map's (generateCells: the same on every world)
 * until one is wrecked. Then it gets a row here, per world: where it stands now (x, y), the tribe and level it keeps
 * wherever it goes, where the map first had it (ox, oy), and when it was wrecked (down_at). Twelve hours on (RESPAWN_MS)
 * the sweep moves it: its yard (the save at the old spot's base id) goes, and it stands somewhere new and free on the map,
 * whole (no save yet: tribeSaveV3 makes it afresh when it's looked at). The spot the map first had it is empty from then.
 *
 * Kept in memory (all worlds' rows: a few per wrecked yard), so the map's lookups stay as quick as the generated map's:
 * mr3WildGen and mr3WildTribe stand in for getGeneratedCells().get and mr3CellTribe where a tribe yard may have moved.
 */

export const RESPAWN_MS = 12 * 60 * 60 * 1000;

interface WildRow {
  world: string;
  x: number;
  y: number;
  ox: number;
  oy: number;
  /** The tribe: 0-3, or MR3_MOLOCH_INDEX. */
  tribe: number;
  variant: number;
  /** The generated level (a yard of Moloch's is at his level nearest it: tribeOutpostCell, tribeSaveV3). */
  level: number;
  down_at: Date | null;
}

interface WorldWild {
  /** Where the moved (or wrecked) yards stand now. */
  at: Map<number, WildRow>;
  /** The generated spots whose yard stands somewhere else now. */
  gone: Set<number>;
}

const worlds = new Map<string, WorldWild>();
let loaded = false;

const sql = (q: string, params: unknown[] = []) => postgres.em.getConnection().execute(q, params);

const worldOf = (world: string): WorldWild => {
  let w = worlds.get(world);
  if (!w) {
    w = { at: new Map(), gone: new Set() };
    worlds.set(world, w);
  }
  return w;
};

const index = (row: WildRow) => {
  const w = worldOf(row.world);
  w.at.set(cellKey(row.x, row.y), row);
  if (row.ox >= 0 && (row.ox !== row.x || row.oy !== row.y)) w.gone.add(cellKey(row.ox, row.oy));
};

export const ensureMr3Wild = async (): Promise<void> => {
  await sql(`CREATE TABLE IF NOT EXISTS bym.io_mr3_wild (
      world TEXT NOT NULL, x INTEGER NOT NULL, y INTEGER NOT NULL, ox INTEGER NOT NULL, oy INTEGER NOT NULL,
      tribe INTEGER NOT NULL, variant INTEGER NOT NULL DEFAULT 0, level INTEGER NOT NULL, down_at TIMESTAMPTZ NULL,
      moved_at TIMESTAMPTZ NULL, PRIMARY KEY (world, x, y))`);
};

/** Loads the rows (once) and starts the sweep that moves the yards wrecked 12 hours ago. */
export const startMr3Wild = async (): Promise<void> => {
  if (!infernoOnlyConfig.enabled) return;
  await ensureMr3Wild();
  const rows = (await sql(`SELECT world, x, y, ox, oy, tribe, variant, level, down_at FROM bym.io_mr3_wild`)) as WildRow[];
  for (const r of rows) index({ ...r, down_at: r.down_at ? new Date(r.down_at) : null });
  loaded = true;
  setInterval(() => sweepMr3Wild().catch((err) => logger.error(`Map Room 3 respawns: ${err}`)), 60_000);
  setTimeout(() => sweepMr3Wild().catch((err) => logger.error(`Map Room 3 respawns: ${err}`)), 5_000);
};

/** For tests: the rows read again from the table. */
export const reloadMr3Wild = async (): Promise<void> => {
  worlds.clear();
  const rows = (await sql(`SELECT world, x, y, ox, oy, tribe, variant, level, down_at FROM bym.io_mr3_wild`)) as WildRow[];
  for (const r of rows) index({ ...r, down_at: r.down_at ? new Date(r.down_at) : null });
  loaded = true;
};

/**
 * The generated cell at x, y on this world, the moves counted: a moved tribe yard where it stands now (a tribe outpost of
 * its level), nothing where the map first had one that has moved. Otherwise the generated map's.
 */
export const mr3WildGen = (world: string | null | undefined, x: number, y: number): GeneratedCell | undefined => {
  const key = cellKey(x, y);
  const w = world ? worlds.get(world) : undefined;
  if (w) {
    const row = w.at.get(key);
    if (row) return { x, y, type: EnumYardType.OUTPOST, level: row.level };
    if (w.gone.has(key)) return undefined;
  }
  return getGeneratedCells().get(key);
};

/** (22 December) mr3WildGen with the generated map's cell in hand (`gen`), for a whole view at once; null: nothing moved here. */
export const mr3WildView = (world: string | null | undefined): ((x: number, y: number, gen: GeneratedCell | undefined) => GeneratedCell | undefined) | null => {
  const w = world ? worlds.get(world) : undefined;
  if (!w || (!w.at.size && !w.gone.size)) return null;
  return (x, y, gen) => {
    const key = cellKey(x, y);
    const row = w.at.get(key);
    if (row) return { x, y, type: EnumYardType.OUTPOST, level: row.level };
    return w.gone.has(key) ? undefined : gen;
  };
};

const tribeOfRow = (row: WildRow): Mr3CellTribe => {
  if (row.tribe === MR3_MOLOCH_INDEX)
    return { index: MR3_MOLOCH_INDEX, moloch: true, wmid: MR3_MOLOCH_WMID, tid: MR3_MOLOCH_TID, name: "Moloch", variant: row.variant };
  const index = ((row.tribe % Tribes.length) + Tribes.length) % Tribes.length;
  return { index, moloch: false, wmid: index * 10 + 1, tid: index, name: Tribes[index], variant: 0 };
};

/** The tribe of the place at x, y on this world (a moved tribe yard keeps its own; else mr3CellTribe). */
export const mr3WildTribe = (world: string | null | undefined, x: number, y: number): Mr3CellTribe => {
  const row = world ? worlds.get(world)?.at.get(cellKey(x, y)) : undefined;
  return row ? tribeOfRow(row) : mr3CellTribe(x, y);
};

/** The moved yards on a world (for the minimap): [x, y, moloch, tribe] where they stand, and the emptied spots. */
export const mr3WildMoves = (world: string): { at: [number, number, boolean, number][]; gone: [number, number][] } => {
  const w = worlds.get(world);
  if (!w) return { at: [], gone: [] };
  return {
    at: [...w.at.values()].map((r) => [r.x, r.y, r.tribe === MR3_MOLOCH_INDEX, r.tribe]),
    gone: [...w.gone].map((k) => [k >> 16, k & 0xffff]),
  };
};

/** When the yard at x, y was wrecked (it moves RESPAWN_MS later), or null. */
export const mr3WildDownAt = (world: string, x: number, y: number): Date | null =>
  worlds.get(world)?.at.get(cellKey(x, y))?.down_at ?? null;

/**
 * A tribe yard wrecked (90% or more, at an attack's end: baseSave): noted, so it moves in 12 hours. Its tribe and level
 * are kept from where it is now. Nothing for anything but a tribe outpost.
 */
export const mr3WildDown = async (world: string | null | undefined, baseid: string): Promise<void> => {
  if (!infernoOnlyConfig.enabled || !world || !loaded) return;
  const x = parseInt(baseid.slice(-6, -3));
  const y = parseInt(baseid.slice(-3));
  if (!Number.isInteger(x) || !Number.isInteger(y) || baseid !== generateBaseId(world, x, y, MapRoomVersion.V3)) return;
  const gen = mr3WildGen(world, x, y);
  if (gen?.type !== EnumYardType.OUTPOST) return;
  const w = worldOf(world);
  const key = cellKey(x, y);
  let row = w.at.get(key);
  if (row?.down_at) return;
  if (!row) {
    const t = mr3CellTribe(x, y);
    row = { world, x, y, ox: x, oy: y, tribe: t.moloch ? MR3_MOLOCH_INDEX : t.index, variant: t.variant, level: gen.level ?? 45, down_at: null };
  }
  row.down_at = new Date();
  index(row);
  await sql(
    `INSERT INTO bym.io_mr3_wild (world, x, y, ox, oy, tribe, variant, level, down_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (world, x, y) DO UPDATE SET down_at = EXCLUDED.down_at`,
    [world, x, y, row.ox, row.oy, row.tribe, row.variant, row.level, row.down_at],
  );
};

/**
 * A free spot for a yard on this world: off the dead ground and every place, a cell clear of any player's. (18 December,
 * the tribes' territories: in its own tribe's territory when `tribe` is one of the four (mr3Territory), so the territories
 * stay as they are; Moloch's anywhere; anywhere if its tribe's ground has no room in 4,000 tries.)
 */
const freeSpot = async (world: string, tribe?: number): Promise<{ x: number; y: number } | null> => {
  const held = (await sql(`SELECT x, y, uid FROM bym.world_map_cell WHERE world_id = ? AND map_version = ?`, [world, MapRoomVersion.V3])) as {
    x: number;
    y: number;
    uid: number;
  }[];
  const taken = new Set(held.map((c) => cellKey(c.x, c.y)));
  const players = held.filter((c) => Number(c.uid) > 0);
  const w = worldOf(world);
  const own = infernoOnlyConfig.enabled && tribe !== undefined && tribe >= 0 && tribe < 4;
  for (let i = 0; i < 8000; i++) {
    const x = Math.floor(Math.random() * MapRoom3.WIDTH);
    const y = Math.floor(Math.random() * MapRoom3.HEIGHT);
    const key = cellKey(x, y);
    if (taken.has(key) || w.at.has(key)) continue;
    if (own && i < 4000 && mr3Territory(x, y) !== tribe) continue;
    const gen = mr3WildGen(world, x, y);
    if (gen?.type !== undefined || isDeadCell(gen)) continue;
    if (players.some((p) => getHexDistance(p.x, p.y, x, y) < 2)) continue;
    return { x, y };
  }
  return null;
};

/** Moves a yard to a free spot now: its old yard (the save) goes, it stands whole somewhere new. */
const move = async (row: WildRow): Promise<boolean> => {
  const spot = await freeSpot(row.world, row.tribe);
  if (!spot) return false;
  const w = worldOf(row.world);
  const oldBaseid = generateBaseId(row.world, row.x, row.y, MapRoomVersion.V3);
  // (the old spot's cell too: an attack on a tribe yard writes one, baseModeAttack)
  await sql(`DELETE FROM bym.world_map_cell WHERE world_id = ? AND map_version = ? AND x = ? AND y = ? AND uid = 0`, [row.world, MapRoomVersion.V3, row.x, row.y]);
  await sql(`DELETE FROM bym.save WHERE baseid = ? AND type = 'tribe'`, [oldBaseid]);
  await sql(`DELETE FROM bym.io_mr3_wild WHERE world = ? AND x = ? AND y = ?`, [row.world, row.x, row.y]);
  w.at.delete(cellKey(row.x, row.y));
  const moved: WildRow = { ...row, x: spot.x, y: spot.y, down_at: null };
  // (a yard back on the very spot the map first had it is the generated one again: no row)
  if (moved.x === moved.ox && moved.y === moved.oy) {
    w.gone.delete(cellKey(moved.ox, moved.oy));
    return true;
  }
  // (any stale yard at the new spot's base id: none should be, a spot with no yard; gone so it's made whole)
  await sql(`DELETE FROM bym.save WHERE baseid = ? AND type = 'tribe'`, [generateBaseId(row.world, spot.x, spot.y, MapRoomVersion.V3)]);
  await sql(
    `INSERT INTO bym.io_mr3_wild (world, x, y, ox, oy, tribe, variant, level, down_at, moved_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, now())
     ON CONFLICT (world, x, y) DO UPDATE SET ox = EXCLUDED.ox, oy = EXCLUDED.oy, tribe = EXCLUDED.tribe, variant = EXCLUDED.variant,
       level = EXCLUDED.level, down_at = NULL, moved_at = now()`,
    [moved.world, moved.x, moved.y, moved.ox, moved.oy, moved.tribe, moved.variant, moved.level],
  );
  index(moved);
  logger.info(`Map Room 3: a wrecked tribe yard moved from ${row.x},${row.y} to ${spot.x},${spot.y}`);
  return true;
};

/** Is an attack on the yard at this base id under way (its save's attack, 7 minutes)? Then it waits. */
const beingAttacked = async (baseid: string): Promise<boolean> => {
  const rows = (await sql(`SELECT attackid, savetime FROM bym.save WHERE baseid = ? AND type = 'tribe' LIMIT 1`, [baseid])) as {
    attackid: number;
    savetime: number;
  }[];
  const s = rows[0];
  return !!s && Number(s.attackid) !== 0 && Date.now() / 1000 - Number(s.savetime) < 7 * 60;
};

/** The yards wrecked RESPAWN_MS ago or more are moved (each minute). */
export const sweepMr3Wild = async (now = Date.now()): Promise<number> => {
  let n = 0;
  for (const w of worlds.values()) {
    for (const row of [...w.at.values()]) {
      if (!row.down_at || now - row.down_at.getTime() < RESPAWN_MS) continue;
      if (await beingAttacked(generateBaseId(row.world, row.x, row.y, MapRoomVersion.V3))) continue;
      if (await move(row)) n++;
    }
  }
  return n;
};

/** A home put down at x, y (services/maproom/v3/ioMr3.ts placeHome): a moved yard standing there goes somewhere else. */
export const mr3WildEvict = async (world: string, x: number, y: number): Promise<void> => {
  const row = worlds.get(world)?.at.get(cellKey(x, y));
  if (row) await move(row).catch((err) => logger.error(`Map Room 3 respawns: ${err}`));
};
