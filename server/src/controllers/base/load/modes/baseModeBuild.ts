import { creditReferral } from "../../../../services/user/referrals.js";
import { Save } from "../../../../database/models/save.model.js";
import { User } from "../../../../database/models/user.model.js";
import { postgres } from "../../../../server.js";
import { BaseMode } from "../../../../enums/Base.js";
import { logger } from "../../../../utils/logger.js";
import { balancedReward } from "../../../../services/base/balancedReward.js";
import { resetInvasionWaves } from "../../../../services/events/wmi/invasionUtils.js";
import { isAttackActive } from "../../../../services/base/isAttackActive.js";
import { baseUnderAttackErr, permissionErr } from "../../../../errors/errors.js";
import { infernoOnlyConfig } from "../../../../config/InfernoOnlyConfig.js";
import { isMr3BaseId } from "../../../../services/maproom/v3/mr3Layouts.js";
import { mr3Refusal } from "../../../../services/maproom/v3/ioMr3.js";
import { joinOrCreateWorld } from "../../../../services/maproom/v2/joinOrCreateWorld.js";
import { MapRoomVersion } from "../../../../enums/MapRoom.js";
import { WorldMapCell } from "../../../../database/models/worldmapcell.model.js";
import { withYardLock } from "../../../../services/maproom/yardLock.js";
import { Maproom } from "../../../../database/models/maproom.model.js";
import { Reward } from "../../../../enums/Rewards.js";
import { liveAttackOn, liveAttacksOn } from "../../../../services/replays/liveAttacks.js";

/**
 * Inferno-only: there is no Map Room 1 and no Town Hall 6 gate. The first time a save is
 * loaded it is dropped onto a Map Room 2 world and flagged as upgraded, so the client
 * boots directly into the MR2 experience. Also migrates accounts that existed before the
 * server was switched to inferno-only.
 */
/**
 * Inferno-only: the stock server hands out overworld event rewards as the Town Hall levels up
 * (balancedReward: the Krallen champion and King of the Hill data at level 6, Korath at 7...).
 * None of that exists in the Inferno - there is no champion cage - and the client's reward system
 * is switched off in Inferno yards, so a save carrying them fails to load. Never grant them, and
 * strip them from saves that already have them.
 */
const OVERWORLD_REWARDS = new Set<string>([Reward.KRALLEN, Reward.KORATH, Reward.REZGHUL, Reward.DIAMOND_SPURTZ]);

const stripOverworldRewards = (save: Save) => {
  let changed = false;

  if (save.krallen != null) {
    save.krallen = null;
    changed = true;
  }
  if (Array.isArray(save.champion) && save.champion.length > 0) {
    save.champion = [];
    changed = true;
  }
  if (save.rewards) {
    for (const key of Object.keys(save.rewards)) {
      if (OVERWORLD_REWARDS.has(key)) {
        delete save.rewards[key];
        changed = true;
      }
    }
  }
  return changed;
};

const ensureInfernoWorld = async (user: User, save: Save) => {
  if (!infernoOnlyConfig.enabled) return;
  if (save.mapversion === MapRoomVersion.V2 && save.worldid && save.homebase) return;

  // (21 December: a new account's first load sent again before the first was answered (a slow phone's retry, two tabs)
  // found no home yet either, and each took one: the same yard at 2 to 4 places on the map for good, the world's count
  // of players raised as often.) One at a time, and the home a load ahead of this one took is this one's too.
  await withYardLock(`first-home:${user.userid}`, async () => {
    const [now] = (await postgres.em.getConnection().execute(
      `SELECT worldid, homebase, cell_cellid AS cell FROM bym.save WHERE basesaveid = ? AND mapversion = ? AND worldid IS NOT NULL AND homebase IS NOT NULL AND cell_cellid IS NOT NULL`,
      [save.basesaveid, MapRoomVersion.V2]
    )) as { worldid: string; homebase: string[]; cell: number }[];
    const cell = now ? await postgres.em.findOne(WorldMapCell, { cellid: now.cell }) : null;
    if (now && cell) {
      save.usemap = 1;
      save.worldid = now.worldid;
      save.homebase = now.homebase;
      save.cell = cell;
    } else {
      await joinOrCreateWorld(user, save);
    }
    save.mr2upgraded = true;
    save.mapversion = MapRoomVersion.V2;

    const maproom1 = await postgres.em.findOne(Maproom, { userid: user.userid });
    if (maproom1) postgres.em.remove(maproom1);

    postgres.em.persist(save);
    await postgres.em.flush();
  });
};

/**
 * Retrieves the save data for the user based on the provided `baseid`.
 * If the baseid matches the user's save, it returns the existing save.
 * Otherwise, it attempts to find and load the requested base.
 * If no save is found for the baseid, return null.
 *
 * @param {User} user - The authenticated user object.
 * @param {string} baseid - The base identifier for the requested save.
 * @param {object} options - (22 December) Columns to leave out of another yard's read (the half-minute poll's).
 * @returns {Promise<Save | null>} The user's save object or null if not found.
 */
export const baseModeBuild = async (user: User, baseid: string, options: { exclude?: any } = {}): Promise<Save> => {
  const userSave = user.save;

  // If no user save is found, setup MR1 & create a default save for the user.
  if (!userSave) {
    logger.info("User save not found; creating a default save.");
    const newSave = await Save.createMainSave(postgres.em, user);
    await ensureInfernoWorld(user, newSave);
    await creditReferral(user, newSave);
    return newSave;
  }

  // Default mode only runs once on initial base load
  if (baseid === BaseMode.DEFAULT) {
    refuseUnderAttack(userSave);
    // (18 October: under an attack the player watches, nothing of the yard is written: it is the attacker's)
    if (await liveAttackOn(userSave)) return userSave;

    await ensureInfernoWorld(user, userSave);

    if (infernoOnlyConfig.enabled) stripOverworldRewards(userSave);
    else await balancedReward(userSave);

    if (userSave.stats?.other) resetInvasionWaves(userSave.stats.other);

    postgres.em.persist(userSave);
    await postgres.em.flush();
    return userSave;
  }

  if (baseid !== userSave.baseid) {
    // (18 October: the player's own copy, when a yard was made twice: the other was a tribe's, a permission error)
    const baseSave =
      (await postgres.em.findOne(Save, { baseid, userid: user.userid }, { orderBy: { basesaveid: "asc" }, ...options })) ??
      (await postgres.em.findOne(Save, { baseid }, { orderBy: { basesaveid: "asc" }, ...options }));

    // (21 December: a Map Room 3 place of theirs taken, abandoned or let go of since: said, not a 500 or "no permission")
    if (infernoOnlyConfig.enabled && isMr3BaseId(baseid) && baseSave?.userid !== user.userid) throw mr3Refusal("That place isn't yours.");
    if (!baseSave) throw new Error(`Base save not found for baseid: ${baseid}`);
    if (baseSave.userid !== user.userid) throw permissionErr();
    refuseUnderAttack(baseSave);

    return baseSave;
  }

  refuseUnderAttack(userSave);
  return userSave;
};

/**
 * A yard under attack can't be opened by its owner (the attack's saves and the owner's would write over each other).
 * (18 October, the user's) With live attacks on it can: the owner watches the attack instead (baseLoad says so,
 * io_watch, and the owner's saves of it are refused while it runs: services/replays/liveAttacks.ts).
 */
const refuseUnderAttack = (save: Save) => {
  if (liveAttacksOn()) return;
  if (isAttackActive(save)) throw baseUnderAttackErr();
};
