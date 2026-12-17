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
 * Inferno-only (17 December, the user's "how are you supposed to heal your outposts [in MR3]... I see no way to do it",
 * and their answer: "1 and also 2 (7 days later like in our mr2)"): repairing a Map Room 3 place of one's own.
 *
 * In the original, Enter opened a place in build mode, and its "your buildings are damaged" popup offered Repair All
 * (free, the buildings mended over their repair times, an hour at most) or Repair Now (Shiny). Here Enter opens the
 * place to look at (nothing is built there: the user's #2), and its card offers the same two (IoVisitUi):
 *  - Repair: the place is whole again after REPAIR_SECONDS_FULL x its damage (an hour for a wrecked one, the original's
 *    longest repair; 5 minutes at least). Kept in Redis (the sorted set mr3:repairs: base id by when), done when the place is next
 *    looked at, listed or swept (every few minutes). An attack started on it before then stops the repair.
 *  - Repair now: the Inferno's finish-now price for that first hour (prices.finishNowFirstHour), and it is whole at once.
 * Whole: every building at full health (buildinghealthdata emptied), damage and destroyed 0, as the idle heal does.
 * (The second half of the answer, a place healing by itself after 7 days without attacks, is idleHeal's: any damage, for
 * Map Room 3's places.)
 */
export const REPAIR_SECONDS_FULL = 3600;
export const REPAIR_SECONDS_MIN = 300;
const SET = "mr3:repairs";

const MR3_PLACES = [EnumYardType.RESOURCE, EnumYardType.STRONGHOLD, EnumYardType.FORTIFICATION];

/** How long a repair of a place this damaged takes (seconds). */
export const repairSeconds = (damage: number) =>
  Math.max(REPAIR_SECONDS_MIN, Math.ceil((REPAIR_SECONDS_FULL * Math.max(0, Math.min(100, damage))) / 100));

/** When the place's repair is done (epoch seconds), or 0: none under way. */
export const repairUntil = async (baseid: string): Promise<number> => {
  try {
    return Number(await redis.send("ZSCORE", [SET, baseid])) || 0;
  } catch {
    return 0;
  }
};

/**
 * How damaged a place is (0-100). 17 December, admintester's #123/#124 ("viewing my own base and still it is not
 * repairing"): a place taken over keeps its wrecked buildings (buildinghealthdata) and destroyed 1, but takeoverCellMR3
 * sets its damage to 0, so it read as whole and nothing offered or started a repair. Its damage when it has one; else a
 * wrecked one (destroyed) 100; else the share of its buildings hurt (at least 1 when any is).
 */
export const placeDamage = (save: Save): number => {
  const damage = Number(save.damage) || 0;
  if (damage > 0) return Math.min(100, damage);
  if (Number(save.destroyed) > 0) return 100;
  const health = save.buildinghealthdata && typeof save.buildinghealthdata === "object" ? Object.keys(save.buildinghealthdata as object).length : 0;
  if (!health) return 0;
  const total = save.buildingdata && typeof save.buildingdata === "object" ? Object.keys(save.buildingdata as object).length : 0;
  return Math.max(1, Math.min(100, Math.round((100 * health) / Math.max(total, health))));
};

const makeWhole = (save: Save) => {
  save.buildinghealthdata = {};
  save.damage = 0;
  save.destroyed = 0;
};

/**
 * A place whose repair is done made whole (and its repair forgotten); true if it was. For the loads of a Map Room 3
 * place (baseModeView, baseModeAttack) before they show it: the caller saves the change with the rest.
 */
export const applyDueRepair = async (save: Save, now = Math.floor(Date.now() / 1000)): Promise<boolean> => {
  if (!infernoOnlyConfig.enabled || !save?.baseid) return false;
  const until = await repairUntil(String(save.baseid));
  if (!until || until > now) return false;
  await forget(String(save.baseid));
  if (isAttackActive(save)) return false;
  makeWhole(save);
  return true;
};

/**
 * 17 December, 12:09, the user's "Viewing your own base does not cause repairs to start in mr3": the owner looking at
 * their own damaged place starts its free repair (as Repair on its card does), unless one is under way or it is being
 * attacked. True if one was started. For baseModeView (the place's load), after applyDueRepair.
 */
export const startRepairOnView = async (save: Save, user: User, now = Math.floor(Date.now() / 1000)): Promise<boolean> => {
  if (!infernoOnlyConfig.enabled || !save?.baseid || !user) return false;
  const id = String(save.baseid);
  if (id.length !== 15 || !id.startsWith("3")) return false;
  if (Number(save.saveuserid) !== Number(user.userid) || save.type === "main") return false;
  const damage = placeDamage(save);
  if (damage <= 0 || isAttackActive(save)) return false;
  if (await repairUntil(id)) return false;
  await redis.send("ZADD", [SET, "NX", String(now + repairSeconds(damage)), id]).catch(() => 0);
  return true;
};

/** An attack started on the place: its repair stops (baseModeAttack). */
export const stopRepair = async (baseid: string) => forget(baseid);

const forget = async (baseid: string) => {
  await redis.send("ZREM", [SET, baseid]).catch(() => 0);
};

/** Every repair that is done, made so in the database (a sweep: the map's damage bars then say so too). */
export const sweepRepairs = async (now = Math.floor(Date.now() / 1000)): Promise<number> => {
  if (!infernoOnlyConfig.enabled) return 0;
  let done = 0;
  const due = ((await redis.send("ZRANGEBYSCORE", [SET, "0", String(now), "LIMIT", "0", "500"]).catch(() => [])) as string[] | null) ?? [];
  const em = postgres.em.fork();
  for (const baseid of due) {
    const save = await em.findOne(Save, { baseid: String(baseid) });
    if (!save) {
      await forget(String(baseid));
      continue;
    }
    if (save && (await applyDueRepair(save, now))) {
      done++;
      em.persist(save);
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

export interface RepairState {
  damage: number;
  /** when its repair is done (epoch seconds), 0 none under way */
  until: number;
  /** how long a repair started now takes */
  seconds: number;
  /** Repair now's price in Shiny */
  shiny: number;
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
 * Its state (`how` "ask"), or a repair started ("repair") or bought ("now"). The answer is the state after.
 */
export const mr3Repair = async (user: User, x: number, y: number, how: "ask" | "repair" | "now"): Promise<RepairState> => {
  const save = await ownPlace(user, x, y);
  const now = Math.floor(Date.now() / 1000);
  if (await applyDueRepair(save, now)) {
    postgres.em.persist(save);
    await postgres.em.flush();
  }
  const damage = placeDamage(save);
  const state = async (): Promise<RepairState> => ({
    damage: placeDamage(save),
    until: placeDamage(save) > 0 ? await repairUntil(String(save.baseid)) : 0,
    seconds: repairSeconds(placeDamage(save)),
    shiny: infernoOnlyConfig.prices.finishNowFirstHour,
  });
  if (how === "ask" || damage <= 0) return state();
  if (isAttackActive(save)) throw mr3Refusal("It's being attacked: repair it once the attack is over.");
  if (how === "repair") {
    if (!(await repairUntil(String(save.baseid)))) {
      const seconds = repairSeconds(damage);
      await redis.send("ZADD", [SET, String(now + seconds), String(save.baseid)]);
    }
    return state();
  }
  // now
  if (isShinyLocked(user)) throw shinyLockedErr();
  const price = infernoOnlyConfig.prices.finishNowFirstHour;
  const home = user.save!;
  if ((Number(home.credits) || 0) < price) throw mr3Refusal(`Repairing it now costs ${price} Shiny.`, Status.CONFLICT);
  home.credits = (Number(home.credits) || 0) - price;
  makeWhole(save);
  await forget(String(save.baseid));
  postgres.em.persist([home, save]);
  await postgres.em.flush();
  return state();
};
