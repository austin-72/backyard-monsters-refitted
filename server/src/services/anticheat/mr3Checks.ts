import type { User } from "../../database/models/user.model.js";
import type { Save } from "../../database/models/save.model.js";
import { infernoOnlyConfig } from "../../config/InfernoOnlyConfig.js";
import { postgres, redis } from "../../server.js";
import { getCurrentDateTime } from "../../utils/getCurrentDateTime.js";
import { logger } from "../../utils/logger.js";
import { checked, flagCheat } from "./cheatReports.js";

/**
 * Inferno-only (19 December, the overnight hunt): a Map Room 3 takeover needed only a save saying "damage 95, over":
 * no buildings, no time, no monsters. Before a place changes hands, the attack must look like one:
 * 1. the save's building health covers most of the place (the game always sends every building it hurt): at least
 *    60% of its counted buildings hurt and 30% down;
 * 2. no faster than an attack can be: newly down ≤ 5 + 4 a second since the attack's load, and 3 or more newly down
 *    take at least 2 s + 0.5 s each (a real level 5 defender fell in 11 s with level 1 monsters);
 * 3. the attack's load listed an army (a monster or a champion).
 * A takeover failing one is reported (mr3_takeover_implausible); withheld only while
 * `anticheat.takeoverGate` is on (flag-only first, to see that real attacks never trip it).
 */
const NOT_COUNTED = new Set([17, 24, 117]);

export const mr3ArmyKey = (userid: number, baseid: string | number) => `mr3:atkarmy:${userid}:${baseid}`;

/** At the attack's load: how many monsters and champions it listed. */
export const noteMr3Army = async (userid: number, baseid: string | number, attackData: unknown, strongholds: string[] = []) => {
  const data = (attackData && typeof attackData === "object" ? attackData : {}) as { monsters?: unknown; champions?: unknown };
  // (an array of { id, count }, or from older callers an object of counts)
  const monsters = Array.isArray(data.monsters)
    ? data.monsters.map((m) => Number((m as { count?: unknown })?.count) || 0)
    : data.monsters && typeof data.monsters === "object" ? Object.values(data.monsters as Record<string, unknown>).map((n) => Number(n) || 0) : [];
  // (19 December, the overnight hunt: the count listed, unchecked, let a script list one monster it didn't have) only
  // what the attacker's main yard houses counts, kind by kind (the Inferno has no champions: none counted)
  let housed: Record<string, unknown> = {};
  try {
    const rows = (await postgres.em.getConnection().execute(
      `SELECT s.monsters->'housed' AS h FROM bym."user" u JOIN bym.save s ON s.basesaveid = u.save_basesaveid WHERE u.userid = ?`,
      [userid],
      "all",
    )) as { h: unknown }[];
    const h = rows[0]?.h;
    housed = h && typeof h === "object" && !Array.isArray(h) ? (h as Record<string, unknown>) : {};
    // (20 December, the user's: and the armies of the player's strongholds whose reach covers the target)
    if (strongholds.length) {
      const more = (await postgres.em.getConnection().execute(
        `SELECT monsters->'housed' AS h FROM bym.save WHERE saveuserid = ? AND baseid IN (${strongholds.map(() => "?").join(", ")})`,
        [userid, ...strongholds],
        "all",
      )) as { h: unknown }[];
      const sum: Record<string, number> = {};
      const add = (o: unknown) => {
        if (!o || typeof o !== "object" || Array.isArray(o)) return;
        for (const [k, n] of Object.entries(o as Record<string, unknown>)) sum[k] = (sum[k] ?? 0) + (Array.isArray(n) ? n.length : Math.max(0, Number(n) || 0));
      };
      add(housed);
      for (const r of more) add(r.h);
      housed = sum;
    }
  } catch {
    housed = {};
  }
  await redis.set(`mr3:atkyards:${userid}:${baseid}`, JSON.stringify(strongholds), "EX", "7200").catch(() => null);
  const have = (k: string) => {
    const n = housed[k];
    return Array.isArray(n) ? n.length : Math.max(0, Number(n) || 0);
  };
  const list = Array.isArray(data.monsters)
    ? data.monsters.map((m) => [String((m as { id?: unknown })?.id ?? ""), Number((m as { count?: unknown })?.count) || 0] as const)
    : data.monsters && typeof data.monsters === "object" ? Object.entries(data.monsters as Record<string, unknown>).map(([k, n]) => [k, Number(n) || 0] as const) : [];
  void monsters;
  const listed = list.reduce((n, [k, c]) => n + Math.min(Math.max(0, c), have(k)), 0);
  await redis.set(mr3ArmyKey(userid, baseid), String(listed), "EX", "7200").catch(() => null);
  // (and the housing's count at the load: the army must be spent (flung) before loot or a defender's losses count)
  const total = Object.keys(housed).reduce((n, k) => n + have(k), 0);
  await redis.set(`mr3:atkhoused:${userid}:${baseid}`, String(total), "EX", "7200").catch(() => null);
  await redis.del(`mr3:spent:${userid}:${baseid}`).catch(() => 0);
};

const farCatapultKey = (userid: number, baseid: string) => `mr3:catfar:${userid}:${baseid}`;
/** A far (paid) attack's save spent resources: the catapult, which a far attack has none of. */
export const noteMr3FarCatapult = async (userid: number, baseid: string) => {
  await redis.set(farCatapultKey(userid, baseid), "1", "EX", "7200").catch(() => null);
};

const why = async (user: User, baseSave: Save, body: Record<string, unknown>): Promise<string | null> => {
  let health: Record<string, unknown> | null = null;
  try {
    const h = typeof body.buildinghealthdata === "string" ? JSON.parse(body.buildinghealthdata) : body.buildinghealthdata;
    health = h && typeof h === "object" && !Array.isArray(h) ? (h as Record<string, unknown>) : null;
  } catch {
    health = null;
  }
  const yard = Object.entries((baseSave.buildingdata ?? {}) as Record<string, { t?: unknown }>).filter(([, b]) => b && typeof b === "object" && !NOT_COUNTED.has(Number(b.t)));
  if (await redis.exists(farCatapultKey(user.userid, String(baseSave.baseid))).catch(() => false)) {
    await redis.del(farCatapultKey(user.userid, String(baseSave.baseid))).catch(() => 0);
    return "catapult used on a far attack";
  }
  if (!yard.length) return null;
  if (!health) return "no building health sent";
  const hurt = yard.filter(([id]) => id in health!).length;
  const down = yard.filter(([id]) => id in health! && Number(health![id]) <= 0).length;
  if (hurt < 0.6 * yard.length || down < 0.3 * yard.length) return `buildings hurt ${hurt}/${yard.length}, down ${down}`;
  const rows = (await postgres.em.getConnection().execute(
    `SELECT floor(extract(epoch FROM attacktime))::bigint AS t, attackreport->>'start' AS start FROM bym.attack_logs
      WHERE attacker_userid = ? AND baseid = ? AND attacktime > now() - interval '15 minutes' ORDER BY attacktime DESC LIMIT 1`,
    [user.userid, String(baseSave.baseid)],
    "all",
  )) as { t: string; start: string | null }[];
  if (!rows[0]) return "no attack log";
  const seconds = Math.max(0, getCurrentDateTime() - Number(rows[0].t));
  const newly = down - (Number(rows[0].start) || 0);
  if (newly > 5 + 4 * seconds) return `${newly} buildings down in ${seconds} s`;
  // (a real level 5 defender fell 11 s after its load with level 1 monsters; stronger ones do it in one wave: the floor
  // is what no player can do, 2 s and half a second a building)
  if (newly >= 3 && seconds < 2 + 0.5 * newly) return `over after ${seconds} s`;
  if ((await redis.get(mr3ArmyKey(user.userid, String(baseSave.baseid))).catch(() => null)) === "0") return "no monsters sent";
  return null;
};

/** Whether this takeover goes ahead (false only while the gate is on and the attack doesn't look like one). */
export const mr3TakeoverAllowed = async (user: User, baseSave: Save, body: Record<string, unknown>): Promise<boolean> => {
  if (!infernoOnlyConfig.enabled || !(await checked(user))) return true;
  let reason: string | null = null;
  try {
    reason = await why(user, baseSave, body);
  } catch (e) {
    logger.warn(`Anticheat: Map Room 3 takeover not checked (${e})`);
    return true;
  }
  if (!reason) return true;
  const gate = (infernoOnlyConfig.anticheat as { takeoverGate?: boolean } | undefined)?.takeoverGate === true;
  await flagCheat({ userid: user.userid, username: user.username }, "mr3_takeover_implausible",
    { baseid: String(baseSave.baseid), damage: Number(baseSave.damage) || 0, level: Number(baseSave.level) || 0, why: reason }, { refused: gate });
  return !gate;
};

/**
 * (19 December, the overnight hunt: one monster housed and never flung was an "army": loot and a defender's losses
 * taken from a script's save) Whether this Map Room 3 attack has spent monsters: the attacker's housing (stored, or this
 * save's update for the main yard) below its count at the load, once in the attack (kept: survivors coming home at the
 * end don't undo it). null when the attack's load wasn't noted (not a Map Room 3 load).
 */
export const mr3ArmySpent = async (userid: number, baseid: string, housedNow: unknown[]): Promise<boolean | null> => {
  const atLoad = await redis.get(`mr3:atkhoused:${userid}:${baseid}`).catch(() => null);
  if (atLoad === null || atLoad === undefined) return null;
  const spentKey = `mr3:spent:${userid}:${baseid}`;
  if (await redis.exists(spentKey).catch(() => false)) return true;
  const count = (m: unknown) => {
    const o = m && typeof m === "object" ? (m as Record<string, unknown>) : null;
    const h = o && o.housed && typeof o.housed === "object" ? (o.housed as Record<string, unknown>) : null;
    if (!h) return null;
    return Object.values(h).reduce((n: number, v) => n + (Array.isArray(v) ? v.length : Math.max(0, Number(v) || 0)), 0);
  };
  const counts = housedNow.map(count).filter((n): n is number => n !== null);
  if (!counts.length) return false;
  if (Math.min(...counts) < (Number(atLoad) || 0)) {
    await redis.set(spentKey, "1", "EX", "7200").catch(() => null);
    return true;
  }
  return false;
};

/**
 * (19 December, the overnight hunt: a main yard has one base id on every map room: the keys an MR3 load left judged a
 * later Map Room 1/2 attack on the same yard, its loot refused) gone at any other attack's load and at an attack's end.
 */
export const clearMr3Army = async (userid: number, baseid: string | number) => {
  await redis.del(mr3ArmyKey(userid, baseid), `mr3:atkhoused:${userid}:${baseid}`, `mr3:spent:${userid}:${baseid}`, `mr3:catfar:${userid}:${baseid}`, `mr3:atkyards:${userid}:${baseid}`).catch(() => 0);
};
