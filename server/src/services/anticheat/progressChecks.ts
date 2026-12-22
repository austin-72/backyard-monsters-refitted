import type { Save } from "../../database/models/save.model.js";
import { BaseType } from "../../enums/Base.js";
import { infernoOnlyConfig } from "../../config/InfernoOnlyConfig.js";
import { monsterStats, mr3MonsterStats } from "../../game-data/stats/monsterStats.js";
import { postgres, redis } from "../../server.js";
import { getCurrentDateTime } from "../../utils/getCurrentDateTime.js";
import { logger } from "../../utils/logger.js";
import { flagCheat } from "./cheatReports.js";
import { hatchedOnMap, storedQueue } from "../base/mapHatch.js";
import { buildingProps, storageCeiling, type SaveCheckInput } from "./saveChecks.js";

/**
 * Inferno-only (3 December, the user's: "There is a web client build here that has a big debug menu of things to mess
 * with the game. Try and make our anti cheat detect most of the things it can do"). The cheat detector's checks of a
 * save against the yard as the server holds it (checkSave runs them last): what a changed game (the base game's web
 * client with its debug menu, CHEATS.md) sends that a fair one can't. Each is checked with room to spare, as the
 * other rules are (cheatReports.ts): a level-up needs its time or Shiny, a game's clock runs at real time, a yard
 * holds what its buildings allow, an attack only takes what the attacker owns.
 *
 * Refused where the gain is plain and keeping the stored value is safe (levels, champions, storage limits,
 * resources past any storage, monsters and champions an attack brings back that the attacker never had); only
 * reported where a fair game's odd case can't be ruled out from one save (a job finished early, too many buildings,
 * monsters past the Compound, the clock, a fast attack).
 */

const obj = (v: unknown): Record<string, any> | null => {
  if (v && typeof v === "object" && !Array.isArray(v)) return v as Record<string, any>;
  if (typeof v !== "string" || !v) return null;
  try {
    const o = JSON.parse(v);
    return o && typeof o === "object" && !Array.isArray(o) ? o : null;
  } catch {
    return null;
  }
};
const arr = (v: unknown): any[] | null => {
  if (Array.isArray(v)) return v;
  if (typeof v !== "string" || !v) return null;
  try {
    const a = JSON.parse(v);
    return Array.isArray(a) ? a : null;
  } catch {
    return null;
  }
};
const lvl = (b: Record<string, any> | undefined) => (b?.l == null ? 1 : Number(b.l) || 0); // (a level 1 building's save has no level)

/** "Close Enough": what is left of a job when it may be finished for free (prices.closeEnoughMinutes, flag
 * io_price_closeenough: GLOBAL.ioCloseEnough). */
const closeEnough = () => (Number(infernoOnlyConfig.prices?.closeEnoughMinutes) || 10) * 60;
/** Room for a save that took long to arrive around a free Close Enough finish (the server's clock then sees more left). */
const CLOSE_ENOUGH_SLACK = 600;
/** Visitors' help: 5% off what is left, 5 helpers a job (BFOUNDATION.Help; the helped yard applies every help it is
 * sent, UPDATES "BH", without counting): room for 8. */
const HELP_LEFT = 0.95 ** 8;
const JOB_SLACK = 180;
/** A finish paid with Shiny pays at least this much of the price the game shows (GetTimeCost). */
const PAID_SHARE = 0.5;
const SPEEDUPS = new Set(["IU", "IF", "IUN", "ITR", "IFD", "IHE", "IEV", "IPU", "IB", "SP1", "SP2", "SP3", "SP4", "FQ"]);
/** A purchase in this save, or in this yard in the last few minutes, may have paid for a finish this save shows. */
const PAID_WINDOW = 300;
const LEVEL_JUMP = 3;
const CHAMPION_TOP = 6;
const SPEED_FACTOR = 1.25;
/** (3 December, the user's review) a save on its way for a long while (a slow server) leaves less real time between two
 * saves' arrival than the game counted between making them: two minutes of room. */
const SPEED_SLACK = 120;
/**
 * Buildings knocked down in an attack, at most, for the seconds since it started (walls and traps aside, as the attack
 * log counts them). The live server's fastest fair attacks: 57 buildings in 35 seconds, 30 in 19, about 1.6 a second
 * from the attack's start to its end (3 December). This is 2.5 times that and 5 more; a yard with few buildings, or one
 * already flattened by an earlier attack (its damage stays), is never "too fast".
 */
const FAST_ATTACK_PER_SECOND = 4;
const FAST_ATTACK_SLACK = 5;
const HOUSING_FACTOR = 2.5;
const HOUSING_SLACK = 100;
const COMPOUND = "128";
const UNDER_HALL = "14";
/** Kinds whose number the Under Hall doesn't limit. */
const UNCOUNTED = new Set(["decoration", "immovable", "mushroom", "enemy", "taunt"]);

const finishPrice = (secondsLeft: number) => {
  const p = infernoOnlyConfig.prices ?? ({} as Record<string, number>);
  const first = Number((p as Record<string, unknown>).finishNowFirstHour) || 10;
  const hour = Number((p as Record<string, unknown>).finishNowPerHour) || 7.5;
  return Math.ceil(first + hour * Math.max(0, secondsLeft / 3600 - 1));
};

const storageOf = (id: string): number => {
  const s = (monsterStats as Record<string, any>)[id]?.props?.cStorage ?? (mr3MonsterStats as Record<string, any>)[id]?.props?.cStorage;
  return Array.isArray(s) && s.length ? Math.min(...s.map(Number).filter((n) => n > 0)) || 0 : 0;
};
/** The counts of a `monsters` field: { housed: { IC1: 6 } } (main yards), or { IC1: 6 } (an attack's survivors). */
const housedOf = (v: unknown): Record<string, number> => {
  const m = obj(v);
  if (!m) return {};
  const src = m.housed && typeof m.housed === "object" ? m.housed : m;
  const out: Record<string, number> = {};
  for (const [k, n] of Object.entries(src)) if (/^I?C\d+$/.test(k) && typeof n !== "object") out[k] = Number(n);
  return out;
};
/** Walls and traps aren't counted as buildings knocked down (services/base/createAttackLog.ts destroyedCount). */
const NOT_KNOCKED = new Set([17, 24, 117]);
/** The yard's own buildings at 0 health in an attack's health data. */
const buildingsDown = (health: Record<string, unknown>, data: unknown) => {
  const yard = (obj(data) ?? {}) as Record<string, any>;
  let n = 0;
  for (const [id, hp] of Object.entries(health)) {
    if (Number(hp) > 0) continue;
    const t = Number(yard[id]?.t);
    if (Number.isFinite(t) && !NOT_KNOCKED.has(t)) n++;
  }
  return n;
};
const housingUsed = (counts: Record<string, number>) => Object.entries(counts).reduce((s, [k, n]) => s + Math.max(0, Number(n) || 0) * storageOf(k), 0);

export const checkProgress = async (input: SaveCheckInput): Promise<void> => {
  const { user, baseSave, body, saveData, isOwner, isAttack, gauntlet } = input;
  const who = { userid: user.userid, username: user.username };
  const now = getCurrentDateTime();
  const where = { baseid: String(baseSave.baseid ?? ""), yard: String(baseSave.type ?? ""), owner: isOwner };

  // ---- the game's clock running fast (a speed hack, "time travel"): `timeplayed` is the seconds the game has run
  // since its last save (GLOBAL._timePlayed: one a second, set back to 0 with each save), so it can't be more than
  // the time since this player's last save reached the server
  try {
    const played = Number(body.timeplayed);
    const sig = `${body.basesaveid}:${body.clienttime}:${body.timeplayed}`;
    const key = `anticheat:tp:${user.userid}`;
    const prev = obj(await redis.get(key));
    if (!prev || prev.sig !== sig) {
      await redis.set(key, JSON.stringify({ t: now, sig }), "EX", "3600");
      const real = prev ? now - Number(prev.t) : NaN;
      if (Number.isFinite(played) && Number.isFinite(real) && real >= 0 && played > real * SPEED_FACTOR + SPEED_SLACK) {
        await flagCheat(who, "game_speed", { ...where, played, real });
      }
    }
  } catch {
    // (no Redis: not checked)
  }

  // ---- points or a yard value no yard can have (the save keeps the old one: baseSave.ts saneScore)
  const scores: Record<string, unknown> = {};
  for (const k of ["points", "basevalue"]) {
    const v = body[k];
    if (v != null && !/^[0-9]{1,15}(\.[0-9]+)?$/.test(String(v).trim())) scores[k] = String(v).slice(0, 40);
  }
  if (Object.keys(scores).length) await flagCheat(who, "score_impossible", { ...where, sent: scores });

  if (isOwner) await ownerChecks(input, who, now, where);
  else if (isAttack && !gauntlet) await attackChecks(input, who, now, where);
  void saveData;
};

type Who = { userid: number; username?: string };
type Where = Record<string, unknown>;

const ownerChecks = async ({ user, baseSave, body, saveData }: SaveCheckInput, who: Who, now: number, where: Where) => {
  const p = buildingProps();
  const main = baseSave.type === BaseType.MAIN;
  const table = p && (main ? p.main : baseSave.type === BaseType.OUTPOST ? p.outpost : null);
  const incoming = table ? obj(saveData.buildingdata) : null;
  const stored = (obj(baseSave.buildingdata) ?? {}) as Record<string, Record<string, any>>;

  // ---- a Shiny purchase now or lately, for this yard: a finish may be paid
  const purchase = saveData.purchase;
  const bought = Array.isArray(purchase) && typeof purchase[0] === "string" ? { item: String(purchase[0]), q: Number(purchase[1]) || 0 } : null;
  const paidKey = `anticheat:paid:${baseSave.baseid}`;
  let paidLately = false;
  try {
    if (bought) await redis.set(paidKey, "1", "EX", String(PAID_WINDOW));
    else paidLately = Boolean(await redis.get(paidKey));
  } catch {
    paidLately = true;
  }

  if (table && incoming) {
    const elapsed = Math.max(0, now - (Number(baseSave.savetime) || now));
    const jumps: unknown[] = [];
    const early: Record<string, unknown>[] = [];
    let earlyPrice = 0;
    for (const [key, b] of Object.entries(incoming)) {
      if (!b || typeof b !== "object") continue;
      const row = b as Record<string, any>;
      const before = stored[key];
      if (!before || String(before.t) !== String(row.t)) continue;
      const prop = table[String(row.t)];
      if (!prop || UNCOUNTED.has(prop.type)) continue;

      // ---- several levels at once (an upgrade is one level, and each takes its time or Shiny)
      // (not when Shiny was spent now or lately: instant upgrades made while a save is on its way go in the next one)
      if (lvl(row) - lvl(before) >= LEVEL_JUMP && !bought && !paidLately) {
        jumps.push({ id: key, type: Number(row.t), name: prop.name, from: lvl(before), to: lvl(row) });
      }

      // ---- a job (build, upgrade, calcify) finished, or cut short, long before its time
      for (const [c, done] of [
        ["cB", () => !(Number(row.cB) > 0)],
        ["cU", () => lvl(row) > lvl(before)],
        ["cF", () => (Number(row.fort) || 0) > (Number(before.fort) || 0)],
      ] as [string, () => boolean][]) {
        const had = Number(before[c]) || 0;
        if (had <= 0) continue;
        const left = had - elapsed; // (what was left when this save came, at the server's clock)
        if (left <= closeEnough() + CLOSE_ENOUGH_SLACK) continue;
        const now_ = Number(row[c]) || 0;
        const cut = now_ > 0 ? now_ < left * HELP_LEFT - JOB_SLACK : done();
        if (!cut) continue;
        early.push({ id: key, type: Number(row.t), name: prop.name, job: c === "cB" ? "build" : c === "cU" ? "upgrade" : "calcify", secondsLeft: Math.round(left), sent: now_ });
        earlyPrice += finishPrice(left);
      }
    }
    if (jumps.length) await flagCheat(who, "building_level_jump", { ...where, buildings: jumps.slice(0, 10) });
    if (early.length) {
      const speedup = bought && SPEEDUPS.has(bought.item);
      const underpaid = speedup && bought!.q < earlyPrice * PAID_SHARE;
      if (underpaid || (!bought && !paidLately)) {
        await flagCheat(who, "building_finished_early", {
          ...where,
          jobs: early.slice(0, 10),
          elapsed,
          why: underpaid ? `paid ${bought!.q} Shiny (${bought!.item}) for finishes the game prices at about ${earlyPrice}` : "no Shiny spent in this yard in the last few minutes",
        });
      }
    }

    // ---- more of a kind than the Under Hall allows (the main yard: the game takes the extras out itself when it loads
    // the yard, BASE.ts, so a fair one never saves them)
    if (main) {
      const hall = Math.max(0, ...Object.values(incoming).filter((b: any) => b && String(b.t) === UNDER_HALL).map((b: any) => lvl(b)));
      const count = (m: Record<string, any>) => {
        const n: Record<string, number> = {};
        for (const b of Object.values(m)) if (b && typeof b === "object" && b.t != null) n[String(b.t)] = (n[String(b.t)] ?? 0) + 1;
        return n;
      };
      const now_ = count(incoming);
      const had = count(stored);
      const over: unknown[] = [];
      for (const [t, n] of Object.entries(now_)) {
        const prop = table[t];
        if (!prop || UNCOUNTED.has(prop.type) || !Array.isArray(prop.quantity) || !prop.quantity.length) continue;
        const limit = t === UNDER_HALL ? 1 : Number(prop.quantity[Math.min(hall, prop.quantity.length - 1)]) || 0;
        if (limit <= 0 && t !== UNDER_HALL) continue; // (none allowed by the table: kinds the Inferno places by other means)
        if (n > limit && n > (had[t] ?? 0)) over.push({ type: Number(t), name: prop.name, count: n, allowed: limit, before: had[t] ?? 0, underHall: hall });
      }
      if (over.length) await flagCheat(who, "building_over_limit", { ...where, kinds: over.slice(0, 10) });
    }

    // ---- more monsters than the Compound holds (main yard; the Extra Housing boost and the Devil's contracts with
    // room to spare)
    if (main && body.monsters != null) {
      const compound = Object.values(incoming).find((b: any) => b && String(b.t) === COMPOUND) as Record<string, any> | undefined;
      const cap = compound ? Number(table[COMPOUND]?.capacity?.[Math.max(0, Math.min(lvl(compound), table[COMPOUND]?.capacity?.length ?? 1) - 1)]) || 0 : 0;
      if (cap > 0) {
        const used = housingUsed(housedOf(body.monsters));
        const usedBefore = housingUsed(housedOf(baseSave.monsters));
        const most = cap * HOUSING_FACTOR + HOUSING_SLACK;
        if (used > most && used > usedBefore) await flagCheat(who, "monsters_over_housing", { ...where, used, capacity: cap, limit: most, before: usedBefore });
      }
    }
  }

  // ---- champions: past their top level, several levels at once, or a handful of new ones at once
  const champs = main ? arr(saveData.champion) : null; // (the game saves its champions with the main yard only: BASE.ts)
  if (champs) {
    const before = arr(baseSave.champion) ?? [];
    const byType = new Map(before.filter((c) => c && typeof c === "object").map((c) => [String(c.t), c]));
    const bad: unknown[] = [];
    let fresh = 0;
    for (const c of champs) {
      if (!c || typeof c !== "object") continue;
      const l = Number(c.l) || 0;
      const was = byType.get(String(c.t));
      if (l > CHAMPION_TOP) bad.push({ type: c.t, level: l, why: `past level ${CHAMPION_TOP}` });
      else if (was && l - (Number(was.l) || 0) >= 2 && !bought && !paidLately) bad.push({ type: c.t, level: l, before: Number(was.l) || 0, why: "two or more levels at once" });
      if (!was) fresh++;
    }
    if (fresh >= 2) bad.push({ newTypes: fresh, why: "two or more champions appeared at once" });
    if (bad.length) await flagCheat(who, "champion_impossible", { ...where, champions: bad.slice(0, 6) });
  }

  // ---- monster training: two or more levels at once (each is a training with its own timer). Not when Shiny was
  // spent now or lately: two trainings finished with Shiny while a save is on its way go in the next save together.
  const academy = obj(body.academy);
  if (academy && !bought && !paidLately) {
    // (21 December: an outpost is sent the main yard's (mapSaveData), and was checked against its own old copy: a player
    // opening one after two trainings of a monster was reported. A monster never trained is level 1: one that came
    // out several levels up wasn't reported)
    const before = (obj(baseSave.type === BaseType.OUTPOST ? user.save?.academy : baseSave.academy) ?? {}) as Record<string, any>;
    const jumped: unknown[] = [];
    for (const [id, a] of Object.entries(academy)) {
      const l = Number((a as any)?.level) || 0;
      const was = Number(before[id]?.level) || 1;
      if (l - was >= 2) jumped.push({ monster: id, from: was, to: l });
    }
    if (jumped.length) await flagCheat(who, "academy_level_jump", { ...where, monsters: jumped.slice(0, 10) });
  }

  // ---- storage limits and resources past any storage (each player's own: their outposts, Improved Packing, the
  // Devil's Contract: storageCeiling). Reported only.
  const resources = obj(body.resources);
  if (resources) {
    let ceiling: number | null = null;
    const heldMax = (obj(baseSave.resources) ?? {}) as Record<string, unknown>;
    const raised: Record<string, number> = {};
    for (const k of ["r1max", "r2max", "r3max", "r4max"]) {
      if (!(k in resources)) continue;
      const n = Number(resources[k]);
      // (no higher than this yard's last save said: a game loaded before outposts were lost keeps counting them)
      if (!Number.isFinite(n) || n <= (Number(heldMax[k]) || 0)) continue;
      ceiling ??= await storageCeiling(user.userid);
      if (n > ceiling * 1.05 + 1000) raised[k] = n;
    }
    if (Object.keys(raised).length) await flagCheat(who, "storage_raised", { ...where, sent: raised, mostPossible: ceiling });
    // (an outpost owner's resources go to the main yard: baseSave's resourcesHandler(userSave, ..., skipCapacity))
    const into: Save | null = baseSave.type === BaseType.OUTPOST ? (user.save ?? null) : baseSave;
    const held = (obj(into?.resources) ?? {}) as Record<string, unknown>;
    const over: Record<string, unknown> = {};
    for (const k of ["r1", "r2", "r3", "r4"]) {
      const d = Number(resources[k]);
      if (!Number.isFinite(d) || d <= 0) continue;
      ceiling ??= await storageCeiling(user.userid);
      const was = Number(held[k]) || 0;
      const limit = ceiling * 1.05 + 1_000_000;
      // The game adds nothing to a full yard (BASE.Fund stops at the storage; only a monster's refund goes past it),
      // and players already over their storage are many (loot, outposts lost): from over it, only a big addition counts.
      const bad = was >= limit ? d > 1_000_000 : was + d > limit;
      if (bad) over[k] = { had: was, added: d, limit: Math.round(limit) };
    }
    if (Object.keys(over).length) await flagCheat(who, "resources_over_storage", { ...where, resources: over });
  }
};

const attackChecks = async ({ user, baseSave, body, saveData }: SaveCheckInput, who: Who, now: number, where: Where) => {
  // ---- a yard knocked down faster than any attack can: the buildings down in this attack (walls and traps aside, those
  // already down when it started left out: the attack log's start) for the seconds since it started
  const health = obj(body.buildinghealthdata);
  if (health) {
    try {
      const rows = (await postgres.em.getConnection().execute(
        `SELECT floor(extract(epoch FROM attacktime))::bigint AS t, attackreport->>'start' AS start FROM bym.attack_logs
          WHERE attacker_userid = ? AND baseid = ? AND ended = false ORDER BY attacktime DESC LIMIT 1`,
        [user.userid, String(baseSave.baseid)],
        "all",
      )) as { t: string; start: string | null }[];
      const started = Number(rows[0]?.t);
      // (a second either way: the database's clock and this one's)
      if (Number.isFinite(started) && now >= started - 1) {
        const seconds = Math.max(0, now - started);
        const down = buildingsDown(health, baseSave.buildingdata) - (Number(rows[0]?.start) || 0);
        const most = FAST_ATTACK_SLACK + FAST_ATTACK_PER_SECOND * seconds;
        if (down > most) await flagCheat(who, "attack_too_fast", { ...where, buildingsDown: down, seconds, mostPossible: most, damage: Number(body.damage) || 0 });
      }
    } catch (e) {
      logger.warn(`Anticheat: attack log not read (${e})`);
    }
  }

  // ---- monsters back from an attack that the attacker never had (the save's survivors become their monsters)
  const back = obj(saveData.attackcreatures);
  if (back) {
    let owned: Record<string, number> | null = null;
    try {
      const rows = (await postgres.em.getConnection().execute(
        `SELECT monsters FROM bym.save WHERE saveuserid = ? AND type IN (?, ?)`,
        [user.userid, BaseType.MAIN, BaseType.OUTPOST],
        "all",
      )) as { monsters: unknown }[];
      owned = {};
      for (const r of rows) for (const [k, n] of Object.entries(housedOf(r.monsters))) owned[k] = (owned[k] ?? 0) + Math.max(0, n || 0);
    } catch {
      owned = null;
    }
    if (owned) {
      const extra: Record<string, unknown> = {};
      for (const [k, n] of Object.entries(back)) {
        if (!/^I?C\d+$/.test(k)) continue;
        // (the browser game sends each kind's survivors, one entry each: Player.ioExportDefenders; the base game a count)
        const c = Array.isArray(n) ? n.length : typeof n === "object" ? NaN : Number(n);
        if (typeof n === "object" && !Array.isArray(n)) continue;
        if (!Number.isFinite(c) || c < 0 || c > (owned[k] ?? 0) + 2) extra[k] = { back: n, owned: owned[k] ?? 0 };
      }
      if (Object.keys(extra).length) await flagCheat(who, "attack_monsters_not_owned", { ...where, monsters: extra });
    }
  }

  // ---- a champion back from an attack that the attacker doesn't have, or higher than theirs
  const champ = arr(saveData.attackerchampion);
  if (champ && champ.length) {
    const mine = new Map((arr(user.save?.champion) ?? []).filter((c) => c && typeof c === "object").map((c) => [String(c.t), Number(c.l) || 0]));
    const bad = champ.filter((c) => c && typeof c === "object" && (!mine.has(String(c.t)) || (Number(c.l) || 0) > (mine.get(String(c.t)) ?? 0)));
    if (bad.length) {
      await flagCheat(who, "attack_champion_not_owned", { ...where, sent: bad.slice(0, 4).map((c) => ({ type: c.t, level: c.l })), owned: [...mine].map(([t, l]) => ({ type: t, level: l })) });
    }
  }
};

/**
 * (Inferno-only, 19 December, the overnight hunt: an attack save's `monsterupdate` became the attacker's monsters as
 * sent: 999 Valgos never hatched; then, refused whole when a kind rose, an attacker whose own yard was raided meanwhile
 * got its flung monsters back) The attacker's housing at its attack's load is noted (noteAttackHousing); an update is
 * taken as a change on that: per kind, what the attack used (at the load less the update) comes off what the yard holds
 * now, never adding. A kind past what it housed at the load (with a hatchery's few to spare) is reported. Without a
 * note (an attack loaded before this), per kind never above what it holds now, a hatchery's few aside. Returns the
 * monsters record to keep.
 */
const housedCounts = (v: unknown): Record<string, number> => {
  const m = obj(v);
  if (!m) return {};
  const src = (m.housed && typeof m.housed === "object" ? m.housed : m) as Record<string, unknown>;
  const out: Record<string, number> = {};
  for (const [k, n] of Object.entries(src)) if (/^I?C\d+$/.test(k)) out[k] = Array.isArray(n) ? n.length : Math.max(0, Math.floor(Number(n) || 0));
  return out;
};
const housingKey = (userid: number, baseid: string) => `atk:housed:${userid}:${baseid}`;

/** At an attack's load: the attacker's main yard's housing, kind by kind. */
export const noteAttackHousing = async (userid: number, baseid: string | number) => {
  try {
    const rows = (await postgres.em.getConnection().execute(
      `SELECT s.monsters AS m FROM bym."user" u JOIN bym.save s ON s.basesaveid = u.save_basesaveid WHERE u.userid = ?`,
      [userid],
      "all",
    )) as { m: unknown }[];
    await redis.set(housingKey(userid, String(baseid)), JSON.stringify(housedCounts(rows[0]?.m)), "EX", "7200");
  } catch (e) {
    logger.warn(`Anticheat: attack housing not noted (${e})`);
  }
};

export const applyMonsterUpdate = async (who: { userid: number; username: string }, before: unknown, after: unknown, baseid: string): Promise<unknown> => {
  const stored = obj(before) ?? {};
  const storedHoused = (obj(stored.housed) ?? {}) as Record<string, unknown>;
  const now = housedCounts(before);
  const sent = housedCounts(after);
  const hatcheries = Math.max(0, Number(stored.hcount) || 0) + 1;
  const spare = 3 * hatcheries;
  // (the note: the housing the attack's game counts from, its last update taken (the load's at first), and what
  // hatcheries added so far in this attack: each save's update is a change on the last one, never counted twice)
  let atLoad: Record<string, number> | null = null;
  let hatchedSoFar: Record<string, number> = {};
  try {
    const raw = await redis.get(housingKey(who.userid, baseid));
    const note = raw ? JSON.parse(String(raw)) : null;
    if (note && typeof note === "object") {
      atLoad = (note.ref && typeof note.ref === "object" ? note.ref : note) as Record<string, number>;
      hatchedSoFar = (note.hatched && typeof note.hatched === "object" ? note.hatched : {}) as Record<string, number>;
    }
  } catch {
    atLoad = null;
  }
  // (newly hatched only of a kind housed at the load or in a hatchery's queue: 3 free of every kind otherwise)
  const queued = JSON.stringify([stored.h ?? null, stored.hcc ?? null]);
  // (21 December: the map runs the yard's queue on until the attack leaves it, more than a few: what left the queue the
  // game sends is hatched (mapHatch.ts), and the queue kept with it. The rest of it than the few above was cut off as
  // never hatched, though gone from the queue, and reported as a cheat's.)
  const map = hatchedOnMap(before, after);
  // (only kinds a hatchery has queued: a raid on the attacker between its map's snapshot and its load made the
  // allowance add monsters that never were)
  const canHatch = (k: string) => queued.includes(`"${k}"`);
  // (reported only when far past: a raid on the attacker while its map was open makes its game count a few more)
  const farPast = (upd: number, was: number) => upd > was * 1.5 + 10;
  const raised: Record<string, { before: number; after: number }> = {};
  const housed: Record<string, unknown> = {};
  for (const k of new Set([...Object.keys(now), ...Object.keys(sent), ...Object.keys(map?.hatched ?? {})])) {
    const fromMap = map?.hatched[k] ?? 0;
    const have = (now[k] ?? 0) + fromMap;
    const upd = sent[k] ?? 0;
    let keep: number;
    if (atLoad) {
      if (fromMap > 0) atLoad[k] = (atLoad[k] ?? 0) + fromMap;
      const was = atLoad[k] ?? 0;
      const used = Math.max(0, was - upd);
      // (a hatchery's few finished meanwhile come in too, a few in the whole attack)
      const room = !map && canHatch(k) ? Math.max(0, spare - (hatchedSoFar[k] ?? 0)) : 0;
      const hatched = Math.min(Math.max(0, upd - was), room);
      if (upd - was > room && farPast(upd, was)) raised[k] = { before: was, after: upd };
      if (hatched > 0) hatchedSoFar[k] = (hatchedSoFar[k] ?? 0) + hatched;
      keep = Math.max(0, have - used) + hatched;
    } else {
      const room = !map && canHatch(k) ? spare : 0;
      if (upd > have + room && farPast(upd, have)) raised[k] = { before: have, after: upd };
      keep = Math.min(upd, have + room);
    }
    if (keep <= 0) continue;
    const arr = storedHoused[k];
    housed[k] = Array.isArray(arr) && arr.length >= keep ? arr.slice(0, keep) : keep;
  }
  if (atLoad) {
    // (the next save's update counts from this one: what it sent, never above what was counted from)
    const ref: Record<string, number> = {};
    for (const k of new Set([...Object.keys(atLoad), ...Object.keys(sent)])) ref[k] = Math.min(sent[k] ?? 0, (atLoad[k] ?? 0) + (hatchedSoFar[k] ?? 0));
    await redis.set(housingKey(who.userid, baseid), JSON.stringify({ ref, hatched: hatchedSoFar }), "KEEPTTL").catch(() => null);
  }
  if (Object.keys(raised).length)
    await flagCheat(who, "attack_monsters_not_owned", { baseid, raised, monsters: sent, atLoad: atLoad ?? undefined }, { refused: true }).catch(() => null);
  // (21 December: the sent queue only when it is the stored one run on: any queue at all was taken as sent)
  return { ...(obj(after) ?? {}), ...("space" in stored ? { space: stored.space } : {}), ...(Array.isArray(stored.h) ? { ...storedQueue(stored), ...map?.queue } : { h: [], hcc: [], hstage: [], hcount: 0 }), housed };
};
