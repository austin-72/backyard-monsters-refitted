import { Save } from "../../database/models/save.model.js";
import { User } from "../../database/models/user.model.js";
import { postgres } from "../../server.js";
import { AttackPermission, MapRoomVersion } from "../../enums/MapRoom.js";
import { getCurrentDateTime } from "../../utils/getCurrentDateTime.js";
import { getLastSeen } from "./getLastSeen.js";
import { isAttackActive } from "../base/isAttackActive.js";
import { calculateBaseLevel } from "../base/calculateBaseLevel.js";
import type { NeighbourData } from "../../types/NeighbourData.js";
import { BaseType } from "../../enums/Base.js";
import { infernoOnlyConfig } from "../../config/InfernoOnlyConfig.js";


type Base = BaseType.MAIN | BaseType.INFERNO;

/**
 * Save fields fetched when updating live neighbour data.
 * Restricted to only what this function needs.
 */
const NEIGHBOUR_SAVE_FIELDS = [
  "userid",
  "baseid",
  "protected",
  "createtime",
  "attackid",
  "attacks",
  "damage",
  "points",
  "basevalue",
] as const;

/**
 * User fields fetched to refresh the display details cached on each neighbour.
 */
const NEIGHBOUR_USER_FIELDS = ["userid", "username", "pic_square"] as const;

/**
 * Updates dynamic fields on cached neighbour data with current save state.
 * Runs on every getNeighbours call to keep attack permissions and level up to date.
 * Filters out neighbours whose saves no longer exist in the database,
 * and any who have since upgraded off MR1.
 *
 * @param {NeighbourData[]} cachedNeighbours - The cached neighbour data
 * @param {Base.MAIN | Base.INFERNO} baseType - Which save type to query for live updates
 * @returns {Promise<NeighbourData[]>} - Updated neighbour data with current attack permissions
 */
export const updateNeighbourData = async (cachedNeighbours: NeighbourData[], baseType: Base, _currentUserId?: number, anyMapVersion = false): Promise<NeighbourData[]> => {
  if (!cachedNeighbours.length) return cachedNeighbours;

  const userIds = cachedNeighbours.map((neighbour) => neighbour.userid);
  // (Inferno-only, 15 December: every main yard is on Map Room 1 too, whatever its version)
  const mr1Filter = baseType === BaseType.MAIN && !anyMapVersion ? { mapversion: MapRoomVersion.V1 } : {};

  const [neighbourUsers, neighbourSaves, lastSeens] = await Promise.all([
    postgres.em.find(
      User,
      { userid: { $in: userIds } },
      { fields: NEIGHBOUR_USER_FIELDS }
    ),

    postgres.em.find(
      Save,
      { type: baseType, userid: { $in: userIds }, ...mr1Filter },
      { fields: NEIGHBOUR_SAVE_FIELDS }
    ),

    getLastSeen(userIds, baseType),
  ]);

  const saves = new Map(neighbourSaves.map((save) => [save.userid, save]));
  const owners = new Map(neighbourUsers.map((owner) => [owner.userid, owner]));

  const currentTime = getCurrentDateTime();
  let needsFlush = false;

  // (Inferno-only, 21 December: nothing is written to the yards listed: a run-out protection says its yard was repaired
  // since it was wrecked (Map Room 2 and an attack's start count its damage as none: getArea, createAttackLog). Set to 0
  // here, by anyone opening Map Room 1, every listed yard went back to its old damage: wrecked on Map Room 2, and no Blood
  // Oath points for attacking it.)
  for (const save of infernoOnlyConfig.enabled ? [] : neighbourSaves) {
    if (save.protected > 0 && save.protected <= currentTime) {
      save.protected = 0;
      postgres.em.persist(save);
      needsFlush = true;
    }
  }

  const updatedNeighbours = cachedNeighbours.flatMap((neighbour) => {
    const neighbourSave = saves.get(neighbour.userid);

    if (!neighbourSave) return [];

    const isProtected = neighbourSave.protected > 0 && neighbourSave.protected > currentTime;
    const lastAttack = neighbourSave.attacks.at(-1);
    const isUnderAttack = isAttackActive(neighbourSave);

    if (!infernoOnlyConfig.enabled && neighbourSave.attackid !== 0 && !isUnderAttack) {
      neighbourSave.attackid = 0;
      postgres.em.persist(neighbourSave);
      needsFlush = true;
    }

    const sevenDays = 7 * 24 * 60 * 60;
    const sevenDayExpiry = neighbourSave.createtime + sevenDays;
    const specialProtection = isProtected && neighbourSave.protected === sevenDayExpiry;

    // TODO:
    // 1. Add AttackPermission.LEVEL_RESTRICTION if the neighbour is more than 5 levels below the attacker.
    // 2. Add AttackPermission.HIGHER_LEVEL if the neighbour is more than 5 levels above the attacker
    // 3. Add AttackPermission.VENGEANCE_MODE for breaking the level restriction if a low level attacked a high level.
    if (specialProtection) {
      neighbour.attackpermitted = AttackPermission.SPECIAL_PROTECTION;
    } else if (isProtected) {
      neighbour.attackpermitted = AttackPermission.DAMAGE_PROTECTION;
    } else if (isUnderAttack && lastAttack) {
      neighbour.attackpermitted = AttackPermission.UNDER_ATTACK;
      neighbour.attacker = lastAttack.name;
    } else {
      neighbour.attackpermitted = AttackPermission.ATTACKABLE;
    }

    neighbour.baseid = neighbourSave.baseid;
    neighbour.level = calculateBaseLevel(neighbourSave.points, neighbourSave.basevalue);
    neighbour.saved = lastSeens.get(neighbour.userid) ?? 0;

    const owner = owners.get(neighbour.userid);

    if (owner) {
      neighbour.username = owner.username;
      neighbour.basename = owner.username;
      neighbour.ownerName = owner.username;
      neighbour.pic = owner.pic_square || "";
    }

    return [neighbour];
  });

  if (needsFlush) await postgres.em.flush();

  return updatedNeighbours;
};
