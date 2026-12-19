import { mr3TribeWmid } from "../maproom/v3/ioMr3.js";
import { questAttackEnded, questPlayerAttackEnded } from "../quests/questHooks.js";
import { AttackLogs } from "../../database/models/attacklogs.model.js";
import { Save } from "../../database/models/save.model.js";
import { User } from "../../database/models/user.model.js";
import { BaseType } from "../../enums/Base.js";
import { infernoOnlyConfig } from "../../config/InfernoOnlyConfig.js";
import { postgres } from "../../server.js";
import { WorldMapCell } from "../../database/models/worldmapcell.model.js";
import { logger } from "../../utils/logger.js";
import type { JsonObject } from "../../types/JsonObject.js";
import { warAttackEnded } from "../alliance/war.js";

/** The four tribes by wmid / 10 (wmid 1, 11, 21, 31: tribeForCell.ts); Moloch's strongholds are wmid 51. */
const TRIBE_NAMES = ["Legionnaire", "Kozu", "Abunakki", "Dreadnaut"];
const INFERNO_TRIBE_NAMES = ["Hellionnaire", "Kozmodeus", "Abaddonakki", "Beelzenaut"];
const MOLOCH_WMID = 51;

/** An attack's saves only add to a log started this long ago at most (an attack lasts minutes). */
const OPEN_LOG_WINDOW_MS = 2 * 60 * 60 * 1000;

/** The name a tribe yard is logged under: its tribe ("Kozmodeus"), or "Moloch". */
export const tribeLogName = (save: Save) => {
  if (save.wmid === MOLOCH_WMID) return "Moloch";
  const names = infernoOnlyConfig.enabled ? INFERNO_TRIBE_NAMES : TRIBE_NAMES;
  // (Inferno-only, 17 December night, the Map Room 3 bug hunt: a Map Room 3 resource place, stronghold or defender keeps
  // its structure's wmid (102 to 104: tribeSaveV3), which named no tribe, and its save no name: its attack log and replay
  // said "IoTester attacked 's yard". It is the yard of the tribe the game shows it as (ioMr3's mr3TribeWmid, by its
  // cell: (x + y) % 4), named so)
  let wmid = Number(save.wmid) || 0;
  // (only these wmids on Map Room 3 here (the server makes no other yards with them); its cell, when loaded, says so too)
  if (infernoOnlyConfig.enabled && wmid >= 102 && wmid <= 104 && Number(save.cell?.map_version ?? 3) === 3) {
    // (17 December: or Moloch's: mr3TribeWmid)
    wmid = mr3TribeWmid(String(save.baseid ?? ""));
    if (wmid === MOLOCH_WMID) return "Moloch";
  }
  return names[Math.floor(wmid / 10)] ?? (save.name || "Wild monsters");
};

/**
 * (1 December, 72's #86) A tribe's wild yard id (wmid) by the name its attack logs and replays give it (tribeLogName's
 * other way): Moloch 51, the four tribes 1, 11, 21, 31; 0 not a tribe's name.
 */
export const tribeWmidByName = (name: string) => {
  if (name === "Moloch") return MOLOCH_WMID;
  const i = (infernoOnlyConfig.enabled ? INFERNO_TRIBE_NAMES : TRIBE_NAMES).indexOf(String(name ?? ""));
  return i >= 0 ? i * 10 + 1 : 0;
};

/** Walls and traps are not counted as buildings destroyed. */
const NOT_COUNTED = new Set([17, 24, 117]);

/**
 * The buildings at 0 health in the yard's health data (only damaged ones are in it), walls and traps aside. (24 October,
 * SUSPECTED-BUGS.md: only the yard's own buildings: any id at 0 in the health data the attack's save sent counted, so
 * one save with thousands of made-up ids was thousands of buildings destroyed.)
 */
const destroyedCount = (save: Save) => {
  const health = (save.buildinghealthdata ?? {}) as Record<string, unknown>;
  const data = (save.buildingdata ?? {}) as Record<string, { t?: number } | undefined>;
  let n = 0;
  for (const [id, hp] of Object.entries(health)) {
    if (Number(hp) > 0) continue;
    const b = data[id];
    if (!b || typeof b !== "object") continue;
    const t = Number(b.t);
    if (!Number.isFinite(t) || NOT_COUNTED.has(t)) continue;
    n++;
  }
  return n;
};

/** A yard's damage (%) as an attack on it begins: its saved damage, or none once its protection has run out. */
const startDamage = (save: Save) => {
  const now = Math.floor(Date.now() / 1000);
  const expired = Number(save.protected) > 0 && Number(save.protected) <= now;
  return expired ? 0 : Math.max(0, Math.min(100, Math.round(Number(save.damage) || 0)));
};

/**
 * Creates a new attack log entry in the database
 *
 * Records information about an attack including attacker and defender details,
 * base type, map coordinates, loot obtained, and attack result data.
 *
 * Inferno-only (3 October): a tribe or Moloch yard is logged too (no defender: defender_userid 0, its
 * tribe's name), with the yard's baseid and level; the attack's saves then fill in its damage, loot and
 * report (updateAttackLog), and the game shows the logs (the top bar's Attack Logs button).
 *
 * @param {User} attacker - The user who initiated the attack
 * @param {User | null} defender - The user who was attacked (null: a tribe yard)
 * @param {Save} save - The save data for the attacked base
 * @returns {Promise<void>}
 */
export const createAttackLog = async (attacker: User, defender: User | null, save: Save) => {
  // (Inferno-only, 18 December, the pre-launch list's #7, "just make sure things appear in the attack log properly": a
  // yard's cell isn't always loaded with it (a place held on Map Room 3, a wild one attacked again), and the log had no
  // x, y and said Map Room 2: its cell looked up by its base id then, Map Room 3's first for a Map Room 3 place)
  let cell: { x?: number; y?: number; map_version?: number } | null | undefined = save.cell as unknown as { x?: number; y?: number; map_version?: number } | null;
  if (infernoOnlyConfig.enabled && save.baseid && (!cell || cell.x == null || cell.map_version == null)) {
    try {
      const found = await postgres.em.fork().find(WorldMapCell, { baseid: save.baseid }, { fields: ["x", "y", "map_version"] as never, orderBy: { map_version: "DESC" } as never, limit: 1 });
      if (found[0]) cell = { x: found[0].x, y: found[0].y, map_version: Number(found[0].map_version) };
    } catch (err) {
      logger.warn(`createAttackLog: no cell for ${save.baseid}: ${err}`);
    }
  }
  const attackLog = postgres.em.create(AttackLogs, {
    attacker_userid: attacker.userid,
    attacker_username: attacker.username,
    attacker_pic_square: attacker.pic_square,

    defender_userid: defender?.userid ?? 0,
    defender_username: defender?.username ?? tribeLogName(save),
    defender_pic_square: defender?.pic_square,

    type: save.type,
    x: cell?.x ?? null,
    y: cell?.y ?? null,

    baseid: save.baseid ?? null,
    level: save.level ?? null,
    damage: 0,
    destroyed: 0,
    ended: false,

    loot: {},
    // (the buildings already down when it starts: a yard keeps an earlier attack's damage; Inferno-only, 15 December:
    // and how wrecked it was (sd, %), as the map shows it: none once its protection has run out. A Blood Oath war
    // scores a yard only when it began less wrecked than WAR_RULES.destroyed: services/alliance/war.ts)
    // (17 December night, the Map Room 3 bug hunt: mv 3, a place on Map Room 3, whose x, y above are Map Room 3's: the
    // game's Jump opens Map Room 3 there, not Map Room 2: getGameAttackLogs)
    attackreport: { start: destroyedCount(save), sd: startDamage(save), ...(Number(cell?.map_version) === 3 ? { mv: 3 } : {}) },
    attacktime: new Date(),
  });

  if (defender) save.lastattackername = attacker.username;

  postgres.em.persist(attackLog);
  await postgres.em.flush();
};

const lootKeys = ["r1", "r2", "r3", "r4"] as const;

/** What an attack save's attackloot gained (its positive r1-r4: a catapult's spending is negative), at most 2e9. */
export const gainsOf = (attackloot: unknown): number => {
  const o = parseObject(attackloot);
  if (!o) return 0;
  let n = 0;
  for (const key of lootKeys) n += Math.max(0, Number(o[key]) || 0);
  return Number.isFinite(n) ? Math.min(2e9, Math.floor(n)) : 0;
};

/** The longest report kept (the client's text; a big yard's log of walls knocked down is long). */
const REPORT_MAX = 40000;

/**
 * A report over REPORT_MAX keeps its first lines, whole, and its end (the loot looted, after the list):
 * cut in the middle, it lost the loot and left a tag open.
 */
export const capReport = (html: string) => {
  if (html.length <= REPORT_MAX) return html;
  const listEnd = html.lastIndexOf("</ul>");
  const tail = listEnd >= 0 ? html.slice(listEnd) : "";
  const room = Math.max(0, REPORT_MAX - tail.length - 40);
  const head = html.slice(0, room);
  const lastItem = head.lastIndexOf("</li>");
  return (lastItem >= 0 ? head.slice(0, lastItem + 5) : "") + "<li>...</li>" + (tail || "</ul>");
};

const parseObject = (value: unknown): Record<string, unknown> | null => {
  if (value && typeof value === "object") return value as Record<string, unknown>;
  if (typeof value !== "string" || !value.length) return null;
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
};

/**
 * Inferno-only: an attack save (baseSave / infernoSave) brings the attacker's open log up to date: the
 * yard's damage and the buildings it has knocked down so far (at 0 health, walls and traps aside, less
 * those already down when it started), the loot (the
 * game's own "Resources Looted": the attack's lootreport, the total so far), the attack's report (the battle
 * log the client writes, ATTACK.LogRead) and, with the last save (`over`), that it ended. A save with no open
 * log (one started before logs were kept, or practice) changes nothing. It never fails the save.
 */
/**
 * Inferno-only (19 December, the pre-launch list's #43): the attack that just took a place marked so in its log
 * (attackreport.took 1): the attacker's latest log of that yard, ended or not. Never fails the takeover.
 */
export const markAttackLogTook = async (attackerUid: number, baseid: string) => {
  if (!infernoOnlyConfig.enabled || !baseid) return;
  try {
    const log = await postgres.em.fork().findOne(
      AttackLogs,
      { attacker_userid: attackerUid, baseid, attacktime: { $gt: new Date(Date.now() - OPEN_LOG_WINDOW_MS) } },
      { orderBy: { attacktime: "DESC" } }
    );
    if (!log) return;
    await postgres.em.getConnection().execute(`UPDATE bym.attack_logs SET attackreport = coalesce(attackreport, '{}'::jsonb) || '{"took": 1}'::jsonb WHERE id = ?`, [log.id]);
  } catch (err) {
    logger.warn(`Attack log: marking a takeover of ${baseid} failed: ${err}`);
  }
};

export const updateAttackLog = async (attacker: User, save: Save, data: { over?: unknown; lootreport?: unknown; paid?: number }) => {
  if (!infernoOnlyConfig.enabled || !save.baseid) return;
  try {
    const log = await postgres.em.findOne(
      AttackLogs,
      {
        attacker_userid: attacker.userid,
        baseid: save.baseid,
        ended: false,
        attacktime: { $gt: new Date(Date.now() - OPEN_LOG_WINDOW_MS) },
      },
      { orderBy: { attacktime: "DESC" } }
    );
    if (!log) return;

    log.damage = Math.max(0, Math.min(100, Math.round(Number(save.damage) || 0)));
    const before = Number(((log.attackreport ?? {}) as Record<string, unknown>).start) || 0;
    log.destroyed = Math.max(log.destroyed || 0, destroyedCount(save) - before);

    // (the totals so far: never less than the last save's)
    const report = parseObject(data.lootreport);
    if (report) {
      const loot: JsonObject = { ...(log.loot ?? {}) };
      for (const key of lootKeys) {
        const n = Math.min(1e13, Math.max(0, Math.round(Number(report[key]) || 0)));
        if (n > (Number(loot[key]) || 0)) loot[key] = n;
      }
      log.loot = loot;
    }

    // (18 October) the loot paid so far, as the server checked it (the quest book counts this, not the report)
    const paid = Math.max(0, Math.floor(Number(data.paid) || 0));
    if (paid > 0) {
      const ar = (log.attackreport ?? {}) as Record<string, unknown>;
      log.attackreport = { ...ar, paid: Math.min(1e13, (Number(ar.paid) || 0) + paid) } as typeof log.attackreport;
    }

    const html = save.attackreport as unknown;
    if (typeof html === "string" && html.length) {
      log.attackreport = { ...(log.attackreport ?? {}), html: capReport(html) };
    }

    if (data.over) {
      log.ended = true;
      log.endtime = new Date();
    }

    if (save.type === BaseType.TRIBE && !log.level && save.level) log.level = save.level;

    postgres.em.persist(log);
    await postgres.em.flush();
    // (the quest book: a player's attack on a player's yard or outpost, ended)
    if (data.over && log.defender_userid) void questPlayerAttackEnded(log);
    // (18 October: wins, loot and buildings destroyed, counted from the log for every attack that ended, a tribe's
    // too; the game reported them itself, so any number could be sent)
    if (data.over) void questAttackEnded(log);
    // (Inferno-only, 15 December: an attack between two alliances at war (Blood Oath) scores for the attacker's side)
    if (data.over && log.defender_userid) void warAttackEnded(log);
  } catch (e) {
    logger.error(`Attack log ${attacker.userid} / ${save.baseid}: not updated: ${e}`);
  }
};
