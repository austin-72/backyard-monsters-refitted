import { postgres } from "../../../server.js";
import { logger } from "../../../utils/logger.js";
import { Save } from "../../../database/models/save.model.js";
import { WorldMapCell } from "../../../database/models/worldmapcell.model.js";
import { MapRoomVersion } from "../../../enums/MapRoom.js";
import { infernoOnlyConfig } from "../../../config/InfernoOnlyConfig.js";
import { monsterStats } from "../../../game-data/stats/monsterStats.js";
import { getCurrentDateTime } from "../../../utils/getCurrentDateTime.js";
import { withYardLock } from "../yardLock.js";

/**
 * Inferno-only (21 December, suggestion #227: "Strongholds B/C/D all have monsters that were in the queue, it seems I
 * have to reopen the strongholds each time for more monsters to spawn in for me to attack with, make it so the monsters
 * can spawn while the map is open rather than having to open the strongholds")
 *
 * A yard's incubators hatch only while the game has that yard open: the game catches the time up when the yard is
 * loaded (BASE: each incubator from its `saved` time). A stronghold is rarely opened, so its queue stood still while
 * its army was used from the map. The server now hatches it as the game would, when the army is read (the attack's
 * plan, worldmapv3/ioplan, and the army itself, worldmapv3/ioarmy): the yard's `monsters` record as the game saves it
 * (BASE.getHousingSaveData):
 *   housed  {id: count}            the Compounds' monsters
 *   space                          the Compounds' room, as the game last worked it out (HOUSING._housingCapacity)
 *   h[i]    [rIP, rCP, mq?]        incubator i's monster in production, its seconds left, its own queue [[id, n]...]
 *   hid[i], hstage[i]              its building id and stage (1 counting down, 2 done and waiting for room, 3/4 starting)
 *   hcc     [[id, n]...]           the Incubation Control Station's queue, handed to idle incubators (BUILDING16.Tick)
 *   saved                          when this was saved: an incubator's catch-up at the next load starts from it
 * Each working incubator (built, not upgrading, not destroyed) hatches one monster per io_hatch seconds (GLOBAL.
 * ioHatchSeconds) while the Compounds have room for it (cStorage, at the player's level: the game's own), its own queue
 * first, then the Control Station's. A monster done with no room waits in its incubator (stage 2), as in the game.
 * The Magma was paid when the monsters were queued (BUILDING13.ioRefundQueue gives it back on a cancel), so nothing
 * is charged. `saved` becomes now, so the game's catch-up at the stronghold's next load doesn't hatch them again.
 */

type Queue = [string, number][];

const queueOf = (v: unknown): Queue =>
  Array.isArray(v) ? (v.filter((e) => Array.isArray(e) && typeof e[0] === "string" && Number(e[1]) > 0).map((e) => [String(e[0]), Math.floor(Number(e[1]))]) as Queue) : [];

const queued = (q: Queue) => q.reduce((t, e) => t + e[1], 0);

/** One of a queue's monsters, taken off its front ("" when empty). */
const takeOne = (q: Queue): string => {
  while (q.length && !(q[0][1] > 0)) q.shift();
  if (!q.length) return "";
  const id = q[0][0] === "C100" ? "C12" : q[0][0];
  if (--q[0][1] <= 0) q.shift();
  return id;
};

/** A monster's room in the Compounds (cStorage), at the player's level of it (CREATURES.GetProperty); 0: not known. */
export const mr3Storage = (id: string, academy: Record<string, any> | null | undefined): number => {
  const s = (monsterStats as Record<string, any>)[id]?.props?.cStorage;
  if (!Array.isArray(s) || !s.length) return 0;
  const level = Math.max(1, Math.floor(Number(academy?.[id]?.level) || 1));
  return Number(s[Math.min(level, s.length) - 1]) || 0;
};

/**
 * The stronghold's hatching caught up to `now` (its `monsters` record changed in place); true when anything moved.
 * Pure (no database): mr3HatchStrongholds stores it.
 */
export const mr3Hatch = (save: Save, academy: Record<string, any> | null | undefined, now: number): boolean => {
  const m = save.monsters && typeof save.monsters === "object" && !Array.isArray(save.monsters) ? (save.monsters as Record<string, any>) : null;
  if (!m || !Array.isArray(m.h) || !Array.isArray(m.hid)) return false;
  const h: any[][] = m.h.map((e: unknown) => (Array.isArray(e) ? [...e] : []));
  const hid: number[] = m.hid.map((v: unknown) => Number(v) || 0);
  const stage: number[] = Array.isArray(m.hstage) ? m.hstage.map((v: unknown) => Number(v) || 0) : [];
  const hcc = queueOf(m.hcc);
  const own = h.map((e) => queueOf(e[2]));
  const busy = h.some((e) => typeof e[0] === "string" && e[0] !== "");
  if (!busy && !queued(hcc) && !own.some((q) => queued(q))) return false;

  const saved = Number(m.saved) || Number(save.savetime) || 0;
  const elapsed = Math.floor(now - saved);
  const hatch = Math.max(0, Number(infernoOnlyConfig.hatchSeconds) || 0);
  if (elapsed <= 0 || elapsed < hatch) return false;

  const housed: Record<string, number> = {};
  if (m.housed && typeof m.housed === "object") for (const [k, v] of Object.entries(m.housed)) if ((Number(v) || 0) > 0) housed[k] = Math.floor(Number(v));
  const space = Number(m.space) || 0;
  let room = space - Object.entries(housed).reduce((t, [k, n]) => t + n * mr3Storage(k, academy), 0);

  const buildings = (save.buildingdata && typeof save.buildingdata === "object" ? save.buildingdata : {}) as Record<string, any>;
  const health = (save.buildinghealthdata && typeof save.buildinghealthdata === "object" ? save.buildinghealthdata : {}) as Record<string, any>;
  const byId = new Map<number, any>();
  for (const b of Object.values(buildings)) if (b && typeof b === "object") byId.set(Number(b.id) || 0, b);
  // (as BUILDING13.ioCanProduce: built and not upgrading; a destroyed one (10 health or less) hatches nothing)
  const working = (i: number) => {
    const b = byId.get(hid[i]);
    if (!b || Number(b.t) !== 13 || Number(b.cB) > 0 || Number(b.cU) > 0) return false;
    const hp = health[String(hid[i])];
    return !(hp !== undefined && hp !== null && Number(hp) <= 10);
  };

  let moved = false;
  for (let i = 0; i < h.length; i++) {
    if (!working(i)) continue;
    let left = elapsed;
    let id = typeof h[i][0] === "string" ? (h[i][0] === "C100" ? "C12" : h[i][0]) : "";
    let st = stage[i] ?? 0;
    let cd = Math.max(0, Number(h[i][1]) || 0);
    if (id === "") st = 0;
    for (let guard = 0; guard < 100000; guard++) {
      if (id === "") {
        // its own queue first (BUILDING13.StartProduction), else the Control Station's (BUILDING16.Tick)
        id = takeOne(own[i]) || takeOne(hcc);
        if (id === "") break;
        st = 1;
        cd = hatch;
        moved = true;
      }
      const needs = st === 1 ? cd : st === 2 ? 0 : hatch;
      if (needs > left) {
        if (st === 1) cd -= left;
        else if (st >= 3) {
          st = 1;
          cd = hatch - left;
        }
        break;
      }
      left -= needs;
      const size = mr3Storage(id, academy);
      if (size <= 0 || size > room) {
        // done, waiting for room (or a monster the server doesn't know: left for the game)
        if (st !== 2 || cd !== 0) moved = true;
        st = 2;
        cd = 0;
        break;
      }
      room -= size;
      housed[id] = (housed[id] ?? 0) + 1;
      id = "";
      st = 0;
      cd = 0;
      moved = true;
    }
    h[i] = id === "" ? ["", 0] : [id, Math.max(0, Math.floor(cd))];
    if (own[i].length) h[i][2] = own[i];
    stage[i] = id === "" ? 0 : st;
  }
  if (!moved) return false;
  save.monsters = { ...m, housed, h, hstage: stage, hcc, saved: now } as never;
  return true;
};

/** (21 December) Whether a yard's record has anything mr3Hatch could hatch now (its first checks, from the record alone). */
const mr3HatchDue = (m: any, savetime: unknown, now: number): boolean => {
  if (!m || typeof m !== "object" || Array.isArray(m) || !Array.isArray(m.h) || !Array.isArray(m.hid)) return false;
  const busy = m.h.some((e: unknown) => Array.isArray(e) && ((typeof e[0] === "string" && e[0] !== "") || queued(queueOf(e[2])) > 0));
  if (!busy && !queued(queueOf(m.hcc))) return false;
  const elapsed = Math.floor(now - (Number(m.saved) || Number(savetime) || 0));
  return elapsed > 0 && elapsed >= Math.max(0, Number(infernoOnlyConfig.hatchSeconds) || 0);
};

/**
 * The player's strongholds (base ids) caught up (mr3Hatch), each under its yard's lock, and stored. For the attack's
 * plan and army: they then read what the strongholds hold now.
 */
export const mr3HatchStrongholds = async (userid: number, academy: Record<string, any> | null | undefined, baseids: string[]): Promise<void> => {
  const now = getCurrentDateTime();
  let ids = [...new Set(baseids.map(String))];
  if (!ids.length) return;
  // (21 December: their queues looked at first, in one query: each stronghold's whole yard was locked and read, one after
  // the other, twice an attack (the plan, then the army), when most have nothing to hatch)
  try {
    const rows = await postgres.em
      .getConnection()
      .execute<{ baseid: string; monsters: unknown; savetime: number }[]>(`SELECT baseid, monsters, savetime FROM bym.save WHERE saveuserid = ? AND baseid IN (${ids.map(() => "?").join(",")})`, [userid, ...ids]);
    const due = new Set(rows.filter((r) => mr3HatchDue(typeof r.monsters === "string" ? JSON.parse(r.monsters) : r.monsters, r.savetime, now)).map((r) => String(r.baseid)));
    ids = ids.filter((id) => due.has(id));
  } catch (err) {
    logger.warn(`Map Room 3 hatching: the queues not looked at first: ${err}`);
  }
  for (const baseid of ids) {
    await withYardLock(baseid, async () => {
      const em = postgres.em.fork();
      const cell = await em.findOne(WorldMapCell, { baseid, uid: userid, map_version: MapRoomVersion.V3 } as never, { populate: ["save"] as never });
      const save = (cell as any)?.save as Save | undefined;
      if (!save) return;
      if (mr3Hatch(save, academy, now)) await em.flush();
    }).catch((err) => logger.error(`Map Room 3 hatching (${baseid}): ${err}`));
  }
};
