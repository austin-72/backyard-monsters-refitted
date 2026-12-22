import { ATTACK_TIMEOUT } from "../../../../services/base/isAttackActive.js";
import { redis } from "../../../../server.js";
import { isMR3Structure } from "../../../../services/maproom/v3/utils/isMR3Structure.js";
import { mr3WildGen } from "../../../../services/maproom/v3/mr3Wild.js";
import { applyDueRepair } from "../../../../services/maproom/v3/mr3Repair.js";
import { Status } from "../../../../enums/StatusCodes.js";
import { ClientSafeError } from "../../../../middleware/clientSafeError.js";
import { BaseMode, BaseType } from "../../../../enums/Base.js";
import { MapRoomCell, MapRoomVersion } from "../../../../enums/MapRoom.js";
import { World } from "../../../../database/models/world.model.js";
import { WorldMapCell } from "../../../../database/models/worldmapcell.model.js";
import { postgres } from "../../../../server.js";
import { damageProtection } from "../../../../services/maproom/v2/damageProtection.js";
import { Save } from "../../../../database/models/save.model.js";
import { User } from "../../../../database/models/user.model.js";
import { tribeSaveHandler } from "../../../../services/maproom/tribeSaveHandler.js";
import { getCurrentDateTime } from "../../../../utils/getCurrentDateTime.js";
import { isUnder } from "../../../../services/maproom/v2/underworld.js";
import { underworldConfig } from "../../../../config/UnderworldConfig.js";
import { validateRange } from "../../../../services/maproom/v2/validateRange.js";
import { ioMr1CheckTarget } from "../../../../services/maproom/v1/ioMapRoom1.js";
import { infernoOnlyConfig } from "../../../../config/InfernoOnlyConfig.js";
import { createAttackLog } from "../../../../services/base/createAttackLog.js";
import { updateResources, Operation } from "../../../../services/base/updateResources.js";
import { flushWithFreshTotals, trackTotals } from "../../../../services/base/freshTotals.js";
import { shinyLockedErr } from "../../../../errors/errors.js";
import { MR1_TRIBE_IDS } from "../../../../game-data/tribes/v1/index.js";
import { expireWildSave } from "./baseModeView.js";
import { registerAttacker } from "../../../../services/maproom/v1/registerAttacker.js";
import { isShinyLocked } from "../../../../services/user/shinyLock.js";
import { checkAttackTarget } from "../../../../services/maproom/v2/attackRefusal.js";
import { isTestMode } from "../../../../services/admin/testMode.js";
import { mr3Allowed, mr3AttackPlan, mr3PlanTotal, mr3PaidItems, mr3PaidKey, mr3Unpaid, mr3BoughtKey, mr3AttackPrice, mr3AttackingKey, mr3Refusal, ioMr3Target, type Mr3Charge, type Mr3Price } from "../../../../services/maproom/v3/ioMr3.js";
import {
  generateNoise,
  getTerrainHeight,
} from "../../../../services/maproom/v2/generateMap.js";

export interface AttackDetails {
  fbid?: string;
  name: string;
  pic_square?: string;
  friend: number;
  count: number;
  starttime: number;
  seen: boolean;
}

interface BaseModeAttack {
  user: User;
  baseid: string;
  mapversion?: MapRoomVersion;
  attackCost?: { resources?: number[]; shiny?: number; ext?: unknown[]; cat?: number };
}

/**
 * Processes an attack from a user against a specific base
 *
 * @param {BaseModeAttack} options - Attack options
 * @returns Result of range validation check
 */
/**
 * Inferno-only (18 December, the user's "Make it so if you are attacking outside of range you cannot use catapults"):
 * the Map Room 3 attacks of this request that are past the attacker's reach (paid for), by "userid:baseid", read once by
 * baseLoad (mr3FarAttack), which tells the game (io_mr3_far): no catapult on such an attack.
 */
export const mr3FarAttacks = new Map<string, number>();

export const mr3FarAttack = (userid: number, baseid: string): boolean => {
  const key = `${userid}:${baseid}`;
  const at = mr3FarAttacks.get(key);
  mr3FarAttacks.delete(key);
  // (and none left behind by a load that failed after it)
  if (mr3FarAttacks.size > 1000) {
    const old = Date.now() - 60000;
    for (const [k, t] of mr3FarAttacks) if (t < old) mr3FarAttacks.delete(k);
  }
  return at !== undefined && Date.now() - at < 60000;
};

/**
 * Inferno-only (19 December, the overnight hunt: "several out-of-reach MR3 attacks loaded at once are paid only once"):
 * a paid Map Room 3 attack takes the player's own short lock (mr3:pay:<userid>) from its price check to its flush, sees
 * the Shiny and resources the database holds then, and writes its price as a change on them (freshTotals): attack loads
 * on different places run side by side (the yard lock is per target), and each wrote "start - one price".
 */
export const baseModeAttack = async (options: BaseModeAttack) => {
  const held = { key: "" };
  try {
    return await baseModeAttackLocked(options, held);
  } finally {
    if (held.key) await redis.del(held.key).catch(() => 0);
  }
};

export const mr3PayLock = async (userid: number): Promise<string> => {
  const key = `mr3:pay:${userid}`;
  for (let i = 0; i < 80; i++) {
    if ((await redis.set(key, "1", "EX", "15", "NX").catch(() => "OK")) === "OK") return key;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw mr3Refusal("Another attack of yours is starting: try again in a moment.");
};

/** (21 December) the attack a player's last load of a yard began, until its first save (baseSave) or two minutes: its id. */
export const attackFreshKey = (userid: number, baseid: string | number) => `atk:fresh:${userid}:${baseid}`;

const baseModeAttackLocked = async ({ user, baseid, mapversion, attackCost }: BaseModeAttack, held: { key: string }) => {
  const userSave = user.save!;
  // (18 October, SUSPECTED-BUGS.md) an attack with no map version was recorded, and then failed with a 500
  // (19 December, the overnight hunt: "mapversion=4 (or 2.5, -1) skips every range check": only Map Rooms 1, 2 and 3)
  if (infernoOnlyConfig.enabled && ![MapRoomVersion.V1, MapRoomVersion.V2, MapRoomVersion.V3].includes(Number(mapversion)))
    throw new ClientSafeError({ message: "That attack request isn't valid (no map version).", status: Status.BAD_REQUEST, data: {}, isClientFriendly: true });
  let save: Save | null = null;

  // (Inferno-only, 15 December: Map Room 1 has no wild monster yards: services/maproom/v1/ioMapRoom1.ts)
  if (infernoOnlyConfig.enabled && mapversion === MapRoomVersion.V1 && MR1_TRIBE_IDS.has(baseid))
    throw new ClientSafeError({ message: "There are no wild monster yards on Map Room 1: find them on Map Room 2.", status: Status.CONFLICT, data: {}, isClientFriendly: true });
  if (mapversion === MapRoomVersion.V1 && MR1_TRIBE_IDS.has(baseid)) {
    save = await tribeSaveHandler(baseid, mapversion, null, user);
  } else {
    // (16 October: the oldest, when a yard was made twice: the same copy every time, bug report #96)
    save = await postgres.em.findOne(Save, { baseid }, { orderBy: { basesaveid: "asc" } });
    if (!save) save = await tribeSaveHandler(baseid, mapversion, userSave.worldid, user);
  }

  // (19 December, the overnight hunt: a Map Room 3 place with nothing there: said, not a 500)
  if (!save && infernoOnlyConfig.enabled && mapversion === MapRoomVersion.V3)
    throw new ClientSafeError({ message: "There's nothing there to attack any more. Close the map and open it again.", status: Status.CONFLICT, data: {}, isClientFriendly: true });
  if (!save) throw new Error(`Save not found for baseid: ${baseid}`);

  const practice = await isTestMode(user);

  // Map Room 2 range first, before anything is written: it was checked after the attack was recorded (the
  // attacker's protection gone, the yard marked under attack) and failed with a 500.
  // (13 October) a player's yard is on the Map Room 2 map whatever version the attacker's game says: with mapversion=1
  // sent, the range wasn't checked at all (any yard on any world could be attacked)
  // (Inferno-only, 15 December: from Map Room 1, a player's main yard on the attacker's list, at any distance: no Map
  // Room 2 range; anything else from it is refused: services/maproom/v1/ioMapRoom1.ts)
  const ioMr1 = infernoOnlyConfig.enabled && mapversion === MapRoomVersion.V1;
  if (ioMr1 && !practice) await ioMr1CheckTarget(user, save);
  // (Inferno-only, 15 December: from Map Room 3, a player's main yard (at their Map Room 3 home) or a Map Room 3 yard
  // on the attacker's world, priced by the server: free within reach, else paid (services/maproom/v3/ioMr3.ts); no
  // Map Room 2 range)
  const ioMr3 = infernoOnlyConfig.enabled && mapversion === MapRoomVersion.V3;
  let mr3Price: Mr3Price | null = null;
  // (21 December: what this attack is charged: its own price and what it bought in range)
  let mr3Charge: Mr3Charge | null = null;
  // (21 December: what of it this attack has paid already (its load asked again), and what is still to pay)
  let mr3Paid: string[] = [];
  let mr3Due = { each: 0, shiny: 0 };
  let mr3FarNoCat = false;
  let mr3PayShiny = false;
  if (ioMr3) {
    if (!(await mr3Allowed(user))) throw mr3Refusal("Map Room 3 isn't open yet.");
    const at = await ioMr3Target(user, userSave, save, baseid);
    // (17 December: a place whose repairs are done is whole first; repairs still under way go on through the attack, as
    // a main yard's do (admintester's #128): services/maproom/v3/mr3Repair.ts)
    if (!practice && save.type !== "main") {
      await applyDueRepair(save);
    }
    if (!practice) {
      // (21 December, the user's "Build 9": the attack's plan may buy strongholds (`ext`, base ids) and the Catapult
      // (`cat`) in range, paid with the attack's own price: services/maproom/v3/ioMr3.ts, mr3AttackPlan)
      const ext: string[] = Array.isArray(attackCost?.ext) ? (attackCost!.ext as unknown[]).map(String).slice(0, 10) : [];
      const wantCat = Boolean(attackCost && Number(attackCost.cat) > 0);
      if (ext.length || wantCat) {
        const plan = await mr3AttackPlan(user, userSave, at.x, at.y);
        mr3Price = plan.attack;
        mr3Charge = mr3PlanTotal(plan, ext, wantCat);
      } else {
        mr3Price = await mr3AttackPrice(user, userSave, at.x, at.y);
        mr3Charge = { each: mr3Price.each, shiny: mr3Price.shiny, ext: [], cat: false, items: [{ id: "attack", each: mr3Price.each, shiny: mr3Price.shiny }] };
      }
      // (21 December: one payment for one attack covered whatever the next load of it bought: a plain far attack, the page
      // closed, and the same attack again with strongholds and the Catapult paid nothing for them. And a load asked again
      // (its answer lost) with nothing left after the payment was refused: "costs ...". Item by item now, before the
      // player's resources are looked at.)
      mr3Paid = await mr3PaidItems(user.userid, save.baseid);
      mr3Due = mr3Unpaid(mr3Charge.items, mr3Paid);
      // (18 December, the user's: 16 cells or more past the nearest reach was out of range; the price as a share of the
      // storage that came after it goes on past every distance, so this isn't given now)
      if (mr3Price.far) throw mr3Refusal("That yard is out of range: it's 16 cells or more outside your reach.");
      // (18 December, the user's "if you are attacking outside of range you cannot use catapults": told to the load;
      // 21 December: unless the Catapult was bought in range)
      if (mr3Price.past > 0 && !mr3Charge.cat) {
        mr3FarAttacks.set(`${user.userid}:${baseid}`, Date.now());
        mr3FarNoCat = true;
      }
      if (mr3Due.each > 0 || mr3Due.shiny > 0) {
        const charge = mr3Due;
        mr3PayShiny = Boolean(attackCost && Number(attackCost.shiny) > 0);
        const paying = attackCost && (mr3PayShiny || Array.isArray(attackCost.resources));
        if (!paying) throw mr3Refusal("That yard is out of reach: open it again on Map Room 3 to see what attacking it costs.");
        // (19 December, the list's #7: never more than the price the player said yes to: the game sends what its card
        // showed (kept up to a minute); a price grown since (reach or storage changed) is refused, with the new one.
        // A game that sends no amount (older) pays the server's as before.)
        const agreed = mr3PayShiny ? Number(attackCost!.shiny) || 0 : Array.isArray(attackCost!.resources) ? Math.max(0, ...attackCost!.resources.map((v: unknown) => Number(v) || 0)) : 0;
        const asked = mr3PayShiny ? charge.shiny : charge.each;
        if (agreed > 0 && asked > agreed)
          throw mr3Refusal(
            mr3PayShiny
              ? `The price went up to ${asked.toLocaleString("en-US")} shiny since you looked: open the place again to see it.`
              : `The price went up to ${asked.toLocaleString("en-US")} each since you looked: open the place again to see it.`,
          );
        // (the overnight hunt: one paid attack of the player's at a time, on what the database holds now)
        held.key = await mr3PayLock(user.userid);
        const fresh = (await postgres.em.getConnection().execute(`SELECT credits, resources FROM bym.save WHERE basesaveid = ?`, [userSave.basesaveid])) as { credits: number; resources: unknown }[];
        if (fresh[0]) {
          userSave.credits = Number(fresh[0].credits) || 0;
          if (fresh[0].resources && typeof fresh[0].resources === "object") userSave.resources = { ...(userSave.resources ?? {}), ...(fresh[0].resources as object) } as typeof userSave.resources;
        }
        trackTotals(userSave);
        if (mr3PayShiny) {
          if (isShinyLocked(user)) throw shinyLockedErr();
          if ((Number(userSave.credits) || 0) < charge.shiny) throw mr3Refusal(`Attacking that yard costs ${charge.shiny} shiny.`);
        } else {
          const res = (userSave.resources ?? {}) as Record<string, number>;
          // (18 December, the user's: all four resources)
          if (["r1", "r2", "r3", "r4"].some((k) => (Number(res[k]) || 0) < charge.each))
            throw mr3Refusal(`Attacking that yard costs ${charge.each.toLocaleString("en-US")} each of bone, coal, sulfur and magma.`);
        }
      }
    }
  }
  const rangeV2 = !ioMr1 && !ioMr3 && (mapversion === MapRoomVersion.V2 || (infernoOnlyConfig.enabled && (save.type === BaseType.MAIN || save.type === BaseType.OUTPOST)));
  if (!practice && rangeV2) {
    const at =
      (await postgres.em.findOne(WorldMapCell, { baseid, map_version: MapRoomVersion.V2 })) ??
      ({ x: parseInt(baseid.slice(-6, -3)), y: parseInt(baseid.slice(-3)), baseid } as unknown as WorldMapCell);
    await validateRange(user, save, MapRoomVersion.V2, { attackCell: at });
  } else if (!practice && infernoOnlyConfig.enabled && save.type === BaseType.TRIBE && mapversion === MapRoomVersion.V1) {
    // (18 October, SUSPECTED-BUGS.md) a wild monster yard on the map, whatever version the game says: with
    // mapversion=1 sent, its range was never checked (any stored tribe or Moloch yard on the world, at any distance)
    const cell = await postgres.em.findOne(WorldMapCell, { baseid, map_version: MapRoomVersion.V2 });
    if (cell) await validateRange(user, save, MapRoomVersion.V2, { attackCell: cell });
  }

  // A wild monster yard: rebuilt if nobody attacked it for 12 hours (as viewing it does), and its
  // savetime moved to this attack, so it isn't rebuilt (its row deleted) while this attack is running.
  if (save.type === BaseType.TRIBE && mapversion !== MapRoomVersion.V1 && mapversion !== MapRoomVersion.V3 && !practice) {
    save = await expireWildSave(save, baseid, mapversion ?? MapRoomVersion.V2, userSave.worldid, user);
    if (!save) throw new Error(`Save not found for baseid: ${baseid}`);
    save.savetime = getCurrentDateTime();
  }

  // Admin test mode: a practice attack on any yard (protection, an owner online and range do not
  // stop it), and nothing is marked on the yard: no attack record, no attack log, no lost protection.
  // The attack's saves write nothing to it either (baseSave.ts). A tribe yard seen for the first time is
  // still stored with its map cell, as viewing it does.

  // (protection, an admin testing, under attack, its player online: services/maproom/v2/attackRefusal.ts, which the
  // map's check before an attack leaves it uses too. No truces: they were taken out of the game, 4 October.)
  // (21 December: this very attack's load asked again (the game asks again when no answer comes) with nothing saved of it
  // yet: it goes on. A player's yard or place was refused, "under attack by another player", for 7 minutes, by the
  // player's own attack, its price paid; and a tribe's was logged twice.)
  const freshKey = attackFreshKey(user.userid, save.baseid);
  const askedAgain = infernoOnlyConfig.enabled && !practice && Number(save.attackid) !== 0 && (await redis.get(freshKey).catch(() => null)) === String(save.attackid);

  if (save.type !== BaseType.TRIBE && !practice && !askedAgain) await checkAttackTarget(save);

  // (Inferno-only, 19 December, the list's #6: one attack at a time on a wild Map Room 3 place or tribe yard, as a
  // player's yard has (checkAttackTarget): two at once, the first to take it left the other's saves refused halfway
  // (their monsters and any price paid lost). Held by a short Redis key, cleared at the attack's end (baseSave).)
  if (infernoOnlyConfig.enabled && !practice && ioMr3 && save.type === BaseType.TRIBE) {
    const key = mr3AttackingKey(save.baseid);
    const got = await redis.set(key, String(user.userid), "EX", String(ATTACK_TIMEOUT), "NX").catch(() => "OK");
    if (got !== "OK") {
      const who = await redis.get(key).catch(() => null);
      if (who !== String(user.userid))
        throw mr3Refusal("Someone else is attacking that place right now. Try again in a few minutes.");
      await redis.set(key, String(user.userid), "EX", String(ATTACK_TIMEOUT)).catch(() => null);
    }
    // (when this attack began: its saves renew the lock only within an attack's length: baseSave)
    await redis.set(`mr3:atkbegan:${user.userid}:${save.baseid}`, String(getCurrentDateTime()), "EX", "7200").catch(() => null);
  }

  // (Inferno-only, 18 December, the pre-launch list's #5, "sure, fix": who held a Map Room 3 place when this attack on it
  // began (0 wild), so a takeover after someone else took it meanwhile is refused (takeoverCellMR3))
  // (19 December, the list's #1: only from a Map Room 3 attack (mapversion 3); the takeover needs this key)
  if (infernoOnlyConfig.enabled && !practice && isMR3Structure(save.wmid) && mapversion === MapRoomVersion.V3) {
    await redis.set(`mr3:atkholder:${user.userid}:${save.baseid}`, String(Math.max(0, Number(save.saveuserid) || 0)), "EX", 7200).catch(() => null);
  }

  if (!practice && save.attacks.length > 3) save.attacks = save.attacks.slice(-2);

  // Track the details of the attack
  const attackDetails: AttackDetails = {
    fbid: "",
    name: user.username,
    pic_square: user.pic_square ?? undefined,
    friend: 0,
    count: 1,
    starttime: getCurrentDateTime(),
    seen: false,
  };

  if (save.type != BaseType.TRIBE && !practice && !askedAgain) save.attacks.push(attackDetails);

  if (!practice && (save.type !== BaseType.TRIBE || mapversion !== MapRoomVersion.V1)) {
    await damageProtection(userSave, BaseMode.ATTACK);
  }

  if (!practice && !askedAgain) save.attackid = Math.floor(Math.random() * 99999) + 1;

  if (mapversion !== MapRoomVersion.V1) {
    // (16 October: the yard's own cell when it has one, else the oldest: a yard made twice had two, bug report #96)
    // (a main yard's Map Room 3 home has its base id too: the cell of the map attacked from, services/maproom/v3/ioMr3.ts)
    let cell = save.cell ?? (await postgres.em.findOne(WorldMapCell, { baseid, map_version: mapversion === MapRoomVersion.V3 ? MapRoomVersion.V3 : MapRoomVersion.V2 }, { orderBy: { cellid: "asc" } }));

    if (!cell) {
      const cellX = parseInt(baseid.slice(-6, -3));
      const cellY = parseInt(baseid.slice(-3));

      const world = await postgres.em.findOne(World, { uuid: userSave.worldid });

      if (!world) throw new Error("No world found.");

      if (mapversion === MapRoomVersion.V3) {
        // (17 December: a tribe yard that moved stands where it is now: mr3Wild)
        const genCell = mr3WildGen(userSave.worldid, cellX, cellY);

        cell = new WorldMapCell(world, cellX, cellY, genCell?.altitude ?? 0);
        cell.uid = save.saveuserid;
        cell.base_type = genCell?.type ?? save.wmid;
        cell.map_version = MapRoomVersion.V3;
        cell.baseid = baseid;
      } else {
        // (Inferno-only: an underworld cell is flat land: services/maproom/v2/underworld.ts)
        const terrainHeight = isUnder(cellX, cellY) ? underworldConfig.height : getTerrainHeight(generateNoise(world.uuid), cellX, cellY);

        cell = new WorldMapCell(world, cellX, cellY, terrainHeight);
        cell.uid = save.saveuserid;
        cell.base_type = MapRoomCell.WM;
        cell.map_version = MapRoomVersion.V2;
        cell.baseid = baseid;
      }
    }

    save.cell = cell;
    postgres.em.persist(cell);
  }

  // Handle attack cost for MR3 attack range
  // (Inferno-only: the server's own price, checked above; what the game sends only says resources or shiny)
  // (19 December, the overnight hunt: "a paid MR3 attack load asked again (the game's own retry when an answer is lost)
  // is charged again": one payment for one attack, noted until it ends (baseSave clears it) or its 7 minutes are up)
  // (21 December: item by item, worked out above: mr3Due)
  const toPay = ioMr3 && !practice && (mr3Due.each > 0 || mr3Due.shiny > 0);
  if (ioMr3) {
    if (toPay) {
      if (mr3PayShiny) userSave.credits = Math.max(0, (Number(userSave.credits) || 0) - mr3Due.shiny);
      else updateResources({ r1: mr3Due.each, r2: mr3Due.each, r3: mr3Due.each, r4: mr3Due.each }, userSave.resources!, Operation.SUBTRACT);
    }
  } else if (mapversion === MapRoomVersion.V3 && attackCost) {
    if (attackCost.resources) {
      const [r1, r2, r3] = attackCost.resources;
      updateResources({ r1, r2, r3 }, userSave.resources!, Operation.SUBTRACT);
    } else if (attackCost.shiny) {
      const shinyLocked = isShinyLocked(user);

      if (shinyLocked) throw shinyLockedErr();
      
      userSave.credits = Math.max(0, userSave.credits - attackCost.shiny);
    }
  }

  const isMR1Tribe = mapversion === MapRoomVersion.V1 && save.type === BaseType.TRIBE;

  if (practice) {
    // Only a tribe yard that was not stored yet is stored (unchanged); nothing else is written.
    if (save.type === BaseType.TRIBE && !isMR1Tribe) {
      postgres.em.persist(save);
      await postgres.em.flush();
    }
    return save;
  }

  if (!isMR1Tribe) postgres.em.persist(save);

  postgres.em.persist(userSave);
  // (the overnight hunt: a paid MR3 attack's price written as a change on what the database holds: freshTotals)
  if (held.key) await flushWithFreshTotals(postgres.em, [userSave]);
  else await postgres.em.flush();
  if (toPay) await redis.set(mr3PaidKey(user.userid, save.baseid), JSON.stringify([...new Set([...mr3Paid, ...mr3Charge!.items.map((i) => i.id)])]), "EX", String(ATTACK_TIMEOUT)).catch(() => null);
  if (infernoOnlyConfig.enabled) await redis.set(freshKey, String(save.attackid), "EX", "120").catch(() => null);
  // (21 December: what it bought in range, for its army (baseLoad, ioarmy) and its saves; and a far attack without the
  // Catapult noted, for the save's check of catapult shots (baseSave: noteMr3FarCatapult))
  // (21 December: and none of an earlier attack on the place that never ended (the page closed) left: its bought stronghold
  // counted for this one, and a Catapult bought now was reported as used on a far attack without one)
  if (ioMr3 && mr3Charge) {
    if (mr3Charge.ext.length || mr3Charge.cat)
      await redis.set(mr3BoughtKey(user.userid, save.baseid), JSON.stringify({ ext: mr3Charge.ext, cat: mr3Charge.cat }), "EX", "7200").catch(() => null);
    else await redis.del(mr3BoughtKey(user.userid, save.baseid)).catch(() => 0);
    if (mr3FarNoCat) await redis.set(`mr3:farnocat:${user.userid}:${save.baseid}`, "1", "EX", "7200").catch(() => null);
    else await redis.del(`mr3:farnocat:${user.userid}:${save.baseid}`).catch(() => 0);
  }

  // Create an attack log and update neighbour attack counters
  if (save.type !== BaseType.TRIBE) {
    const defender = await postgres.em.findOne(User, {
      userid: save.saveuserid,
    });

    if (!defender) throw new Error("Defender user not found.");

    if (mapversion === MapRoomVersion.V1) await registerAttacker(user, defender);
    if (!askedAgain) await createAttackLog(user, defender, save)
  } else if (infernoOnlyConfig.enabled && !isMR1Tribe && !askedAgain) {
    // Inferno-only: tribe and Moloch yards are in the attack logs too (no defender: the tribe's name).
    await createAttackLog(user, null, save);
  }

  return rangeV2 || ioMr1 ? save : await validateRange(user, save, mapversion, { baseid });
};
