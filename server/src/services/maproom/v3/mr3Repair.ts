import { postgres, redis } from "../../../server.js";
import { Save } from "../../../database/models/save.model.js";
import { WorldMapCell } from "../../../database/models/worldmapcell.model.js";
import { User } from "../../../database/models/user.model.js";
import { MapRoomVersion } from "../../../enums/MapRoom.js";
import { EnumYardType } from "../../../enums/EnumYardType.js";
import { Status } from "../../../enums/StatusCodes.js";
import { infernoOnlyConfig } from "../../../config/InfernoOnlyConfig.js";
import { isAttackActive } from "../../base/isAttackActive.js";
import { isShinyLocked } from "../../user/shinyLock.js";
import { shinyLockedErr } from "../../../errors/errors.js";
import { logger } from "../../../utils/logger.js";
import { mr3Refusal } from "./ioMr3.js";

/**
 * Inferno-only (17 December): repairing a Map Room 3 place of one's own.
 *
 * The user's "how are you supposed to heal your outposts [in MR3]" and "1 and also 2 (7 days later like in our mr2)";
 * then at 12:09 "Viewing your own base does not cause repairs to start in mr3"; and admintester's #128 (12:35): "the
 * repairs should work like how a main yard repairs work, everything has its own timer. Look into how the original MR3
 * work when viewing your own base in MR3".
 *
 * In the original, a place of one's own opened in build mode, where each damaged building repairs on its own timer,
 * the way a main yard's do: a building marked repairing (`rE` 1 in its buildingdata) gains maxHealth / min(3600, its
 * repairTime) health a second, from the yard's savetime on, in whoever's game loads it (BFOUNDATION.Tick, the
 * load's catch-up). Here the owner's place opens to look at (nothing is built there: the user's #2), and:
 *  - Looking at it (baseModeView) marks every damaged building repairing, as the original's Repair All did, and when
 *    none was yet, moves its savetime to now: the repairs run from then, each building on its own timer, in every
 *    game that loads it (the owner's, a visitor's, an attacker's). An attack keeps them going, as in a main yard: its
 *    save keeps the buildings (their rE) and stores the health it reached (baseSave, advanceBuildingTimers).
 *  - No building takes more than REPAIR_WINDOW (an hour, the client's cap), so a place repairing since its savetime is
 *    whole by savetime + REPAIR_WINDOW: the server then makes it so (its health data emptied, damage and destroyed 0, the
 *    rE marks taken off): at its next load, or by the sweep (the Redis sorted set mr3:repairs: base id by when).
 *  - Repair now: whole at once, for the Inferno's finish-now price for the first hour (prices.finishNowFirstHour).
 * (The 7-day heal of a place untouched is idleHeal's.)
 */
/** The longest a building's repair takes (the client's cap on repairTime: BFOUNDATION.Tick). */
export const REPAIR_WINDOW = 3600;
const SET = "mr3:repairs";

const MR3_PLACES = [EnumYardType.RESOURCE, EnumYardType.STRONGHOLD, EnumYardType.FORTIFICATION];

type Buildings = Record<string, Record<string, unknown>>;

const healthOf = (save: Save): Record<string, unknown> =>
  save.buildinghealthdata && typeof save.buildinghealthdata === "object" && !Array.isArray(save.buildinghealthdata)
    ? (save.buildinghealthdata as Record<string, unknown>)
    : {};

const buildingsOf = (save: Save): Buildings =>
  save.buildingdata && typeof save.buildingdata === "object" && !Array.isArray(save.buildingdata) ? (save.buildingdata as Buildings) : {};

/** A Map Room 3 place's base id (15 digits starting with 3). */
const isMr3Place = (baseid: unknown) => {
  const id = String(baseid ?? "");
  return id.length === 15 && id.startsWith("3");
};

/** Its buildings marked repairing (rE). */
export const repairingCount = (save: Save): number => Object.values(buildingsOf(save)).filter((b) => Number(b?.rE) > 0).length;

/**
 * How damaged a place is (0-100). 17 December, admintester's #123/#124: a place taken over keeps its wrecked
 * buildings (buildinghealthdata) and destroyed 1, but takeoverCellMR3 sets its damage to 0. Its damage when it has one;
 * else a wrecked one (destroyed) 100; else the share of its buildings hurt (at least 1 when any is).
 */
export const placeDamage = (save: Save): number => {
  const damage = Number(save.damage) || 0;
  if (damage > 0) return Math.min(100, damage);
  if (Number(save.destroyed) > 0) return 100;
  const health = Object.keys(healthOf(save)).length;
  if (!health) return 0;
  const total = Object.keys(buildingsOf(save)).length;
  return Math.max(1, Math.min(100, Math.round((100 * health) / Math.max(total, health))));
};

/** When its repairs are certainly done (epoch seconds): savetime + REPAIR_WINDOW; 0 when none is under way. */
export const repairsDoneBy = (save: Save): number => (repairingCount(save) > 0 ? (Number(save.savetime) || 0) + REPAIR_WINDOW : 0);

const makeWhole = (save: Save) => {
  save.buildinghealthdata = {};
  save.damage = 0;
  save.destroyed = 0;
  const buildings = buildingsOf(save);
  let changed = false;
  const out: Buildings = {};
  for (const [k, b] of Object.entries(buildings)) {
    if (b && typeof b === "object" && b.rE !== undefined) {
      const { rE: _rE, ...rest } = b;
      out[k] = rest;
      changed = true;
    } else {
      out[k] = b;
    }
  }
  if (changed) save.buildingdata = out as never;
};

const forget = async (baseid: string) => {
  await redis.send("ZREM", [SET, baseid]).catch(() => 0);
};

/**
 * (21 December, the user's: "in mr3 when you take a yard everything goes to full health as soon as you take it over")
 * A place just taken: whole at once (its health data emptied, damage and destroyed 0, no repairs under way). For
 * takeoverCellMR3.
 */
export const mr3WholeOnTakeover = async (save: Save) => {
  makeWhole(save);
  await forget(String(save.baseid));
};

const schedule = async (save: Save) => {
  const by = repairsDoneBy(save);
  if (by > 0) await redis.send("ZADD", [SET, String(by), String(save.baseid)]).catch(() => 0);
};

/** (Before 12:35: a repair as one timer, its end kept in mr3:repairs, with no rE marks: still honoured.) */
const legacyUntil = async (baseid: string): Promise<number> => {
  try {
    return Number(await redis.send("ZSCORE", [SET, baseid])) || 0;
  } catch {
    return 0;
  }
};

/**
 * A place whose repairs are done made whole; true if it was. For the loads of a Map Room 3 place (baseModeView,
 * baseModeAttack) before they show it: the caller saves the change with the rest.
 */
export const applyDueRepair = async (save: Save, now = Math.floor(Date.now() / 1000)): Promise<boolean> => {
  if (!infernoOnlyConfig.enabled || !save?.baseid || !isMr3Place(save.baseid)) return false;
  const id = String(save.baseid);
  if (repairingCount(save) > 0) {
    if (now < repairsDoneBy(save) || isAttackActive(save)) return false;
    makeWhole(save);
    await forget(id);
    return true;
  }
  const until = await legacyUntil(id);
  if (!until || until > now) return false;
  await forget(id);
  if (isAttackActive(save) || placeDamage(save) <= 0) return false;
  makeWhole(save);
  return true;
};

/**
 * Its damaged buildings marked repairing (rE 1), as the original's Repair All did; when none was repairing yet, its
 * savetime moved to now (the repairs run from then: savetime is when the stored health was true). True if any was
 * marked. The caller saves it.
 */
const markRepairing = (save: Save, now: number): boolean => {
  const health = healthOf(save);
  const ids = Object.keys(health);
  if (!ids.length) return false;
  const buildings = buildingsOf(save);
  const byId = new Map<string, string>();
  for (const [k, b] of Object.entries(buildings)) byId.set(String(b?.id ?? k), k);
  const already = repairingCount(save) > 0;
  let marked = 0;
  const out: Buildings = { ...buildings };
  for (const id of ids) {
    const k = buildings[id] ? id : byId.get(id);
    if (!k || !out[k] || Number(out[k].rE) > 0) continue;
    out[k] = { ...out[k], rE: 1 };
    marked++;
  }
  if (!marked) return false;
  save.buildingdata = out as never;
  if (!already) save.savetime = now;
  return true;
};

/**
 * 17 December (12:09, and admintester's #128): the owner looking at their own damaged place starts its repairs: each
 * damaged building on its own timer (markRepairing), unless it is being attacked. True if any started. For baseModeView
 * (the place's load), after applyDueRepair; it saves the place.
 */
export const startRepairOnView = async (save: Save, user: User, now = Math.floor(Date.now() / 1000)): Promise<boolean> => {
  if (!infernoOnlyConfig.enabled || !save?.baseid || !user || !isMr3Place(save.baseid)) return false;
  if (Number(save.saveuserid) !== Number(user.userid) || save.type === "main") return false;
  if (placeDamage(save) <= 0 || isAttackActive(save)) return false;
  // (a repair of the old kind, one timer, under way: it stands)
  if (repairingCount(save) === 0 && (await legacyUntil(String(save.baseid))) > now) return false;
  if (!markRepairing(save, now)) return false;
  postgres.em.persist(save);
  await postgres.em.flush();
  await schedule(save);
  return true;
};

/** Every place whose repairs are done, made so in the database (a sweep: the map's damage bars then say so too). */
export const sweepRepairs = async (now = Math.floor(Date.now() / 1000)): Promise<number> => {
  if (!infernoOnlyConfig.enabled) return 0;
  let done = 0;
  const due = ((await redis.send("ZRANGEBYSCORE", [SET, "0", String(now), "LIMIT", "0", "500"]).catch(() => [])) as string[] | null) ?? [];
  const em = postgres.em.fork();
  for (const baseid of due) {
    const save = await em.findOne(Save, { baseid: String(baseid) }, { orderBy: { basesaveid: "asc" } });
    if (!save) {
      await forget(String(baseid));
      continue;
    }
    if (await applyDueRepair(save, now)) {
      done++;
      em.persist(save);
    } else if (repairingCount(save) > 0) {
      // (attacked since: its savetime moved on, and its repairs with it)
      await schedule(save);
    } else {
      await forget(String(baseid));
    }
  }
  await em.flush();
  return done;
};

let timer: ReturnType<typeof setInterval> | null = null;
export const startRepairSweep = () => {
  if (timer || !infernoOnlyConfig.enabled) return;
  timer = setInterval(() => {
    sweepRepairs()
      .then((n) => {
        if (n) logger.info(`Map Room 3 repairs: ${n} place(s) whole again.`);
      })
      .catch((e) => logger.error(`Map Room 3 repairs: the sweep failed: ${e}`));
  }, 3 * 60 * 1000);
  timer.unref?.();
};

/**
 * Inferno-only (19 December, the pre-launch list's #16): Repair all, as Map Room 2's "Heal all": the repairs started on
 * every damaged place the player holds on Map Room 3 that isn't being attacked and isn't repairing already (each
 * building on its own timer, as looking at it does). How many places started.
 */
export const mr3RepairAll = async (user: User): Promise<number> => {
  const worldid = user.save?.worldid;
  if (!worldid) throw mr3Refusal("Your yard is not on the map yet.");
  const cells = await postgres.em.find(WorldMapCell, { world: worldid, map_version: MapRoomVersion.V3, uid: user.userid, base_type: { $in: MR3_PLACES } }, { fields: ["baseid"] as never });
  const ids = cells.map((c) => c.baseid).filter((b): b is string => !!b);
  if (!ids.length) return 0;
  const saves = await postgres.em.find(Save, { baseid: { $in: ids }, saveuserid: user.userid });
  const now = Math.floor(Date.now() / 1000);
  let started = 0;
  const changed: Save[] = [];
  for (const save of saves) {
    if (await applyDueRepair(save, now)) changed.push(save);
    if (placeDamage(save) <= 0 || isAttackActive(save) || repairingCount(save) > 0) continue;
    if ((await legacyUntil(String(save.baseid))) > now) continue;
    if (markRepairing(save, now)) {
      changed.push(save);
      started++;
    }
  }
  if (changed.length) {
    postgres.em.persist(changed);
    await postgres.em.flush();
  }
  for (const save of changed) await schedule(save);
  return started;
};

export interface RepairState {
  damage: number;
  /** how many of its buildings are repairing, each on its own timer */
  repairing: number;
  /** when they are all done at the latest (epoch seconds); 0 none under way */
  until: number;
  /** Repair now's price in Shiny */
  shiny: number;
  /** after Repair now: the Shiny the player has left (the overnight hunt: taken by SQL, not the request's copy) */
  credits?: number;
}

/** The player's own Map Room 3 place at (x, y) on their world, and its save; a refusal if it isn't theirs. */
const ownPlace = async (user: User, x: number, y: number) => {
  const worldid = user.save?.worldid;
  if (!worldid) throw mr3Refusal("Your yard is not on the map yet.");
  const cell = await postgres.em.findOne(WorldMapCell, { world: worldid, map_version: MapRoomVersion.V3, x, y, uid: user.userid, base_type: { $in: MR3_PLACES } });
  if (!cell?.baseid) throw mr3Refusal("That place isn't yours.");
  const save = await postgres.em.findOne(Save, { baseid: cell.baseid }, { orderBy: { basesaveid: "asc" } });
  if (!save || Number(save.saveuserid) !== user.userid) throw mr3Refusal("That place isn't yours.");
  return save;
};

/**
 * Its state (`how` "ask"), its repairs started ("repair", as looking at it does) or bought ("now"). The answer is the
 * state after.
 */
export const mr3Repair = async (user: User, x: number, y: number, how: "ask" | "repair" | "now"): Promise<RepairState> => {
  const save = await ownPlace(user, x, y);
  const now = Math.floor(Date.now() / 1000);
  if (await applyDueRepair(save, now)) {
    postgres.em.persist(save);
    await postgres.em.flush();
  }
  const state = async (): Promise<RepairState> => {
    const damage = placeDamage(save);
    const repairing = damage > 0 ? repairingCount(save) : 0;
    const legacy = damage > 0 && !repairing ? await legacyUntil(String(save.baseid)) : 0;
    return { damage, repairing, until: repairing ? repairsDoneBy(save) : legacy > now ? legacy : 0, shiny: infernoOnlyConfig.prices.finishNowFirstHour };
  };
  if (how === "ask" || placeDamage(save) <= 0) return state();
  if (isAttackActive(save)) throw mr3Refusal("It's being attacked: repair it once the attack is over.");
  if (how === "repair") {
    if (markRepairing(save, now)) {
      postgres.em.persist(save);
      await postgres.em.flush();
      await schedule(save);
    }
    return state();
  }
  // now
  if (isShinyLocked(user)) throw shinyLockedErr();
  // (the overnight hunt: "Repair now double-clicked on one place charges every click": one at a time a place, a few
  // seconds apart)
  if ((await redis.set(`mr3:repairnow:${save.baseid}`, "1", "EX", "5", "NX").catch(() => "OK")) !== "OK")
    throw mr3Refusal("It's being repaired already.", Status.CONFLICT);
  const price = infernoOnlyConfig.prices.finishNowFirstHour;
  const home = user.save!;
  // (the overnight hunt: "Repair now on several places at once is paid once": the price taken by one SQL update on
  // what the database holds, not written back as the request's copy minus one price)
  const paid = (await postgres.em
    .getConnection()
    .execute(`UPDATE bym.save SET credits = credits - ? WHERE basesaveid = ? AND credits >= ? RETURNING credits`, [price, home.basesaveid, price])) as { credits: number }[];
  if (!paid.length) throw mr3Refusal(`Repairing it now costs ${price} Shiny.`, Status.CONFLICT);
  // (the yard's copy left as it is, so the flush doesn't write its older Shiny back: the Shiny left is answered as is)
  makeWhole(save);
  await forget(String(save.baseid));
  postgres.em.persist(save);
  await postgres.em.flush();
  return { ...(await state()), credits: Number(paid[0].credits) || 0 };
};
