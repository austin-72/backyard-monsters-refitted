import { devilEffects, devilEnabled, devilState } from "../../../services/devil/devilContract.js";
import { giftTotPumpkins } from "../../../services/events/trickOrTreat.js";
import { logger } from "../../../utils/logger.js";
import { addPlayerFlags } from "../../../services/user/playerFlags.js";
import { readOwnerFacts } from "../../../services/user/playerFacts.js";
import { checkAttackLoad } from "../../../services/anticheat/requestChecks.js";
import { notePool } from "../../../services/anticheat/lootChecks.js";
import { gauntletAttack, isGauntletBaseId } from "../../../services/events/gauntlet.js";
import { referralsEnabled, takeReferralNotice } from "../../../services/user/referrals.js";
import { getRequiredBuild } from "../../../services/clientBuild.js";
import { healDefenders } from "../../../services/base/defenderHealth.js";
import { MOLOCH_WMID } from "../../../services/maproom/v2/tribeForCell.js";
import { devConfig } from "../../../config/GameConfig.js";
import { Save } from "../../../database/models/save.model.js";
import { postgres, redis } from "../../../server.js";
import type { KoaController } from "../../../utils/KoaController.js";
import { storeItems } from "../../../game-data/store/storeItems.js";
import { User } from "../../../database/models/user.model.js";
import { getFlags } from "../../../game-data/flags.js";
import { getCurrentDateTime } from "../../../utils/getCurrentDateTime.js";
import { ATTACK_MODES, BaseMode, BaseType } from "../../../enums/Base.js";
import { EnumYardType } from "../../../enums/EnumYardType.js";
import { MapRoomVersion } from "../../../enums/MapRoom.js";
import { WORLD_SIZE } from "../../../config/MapRoom2Config.js";
import { RESOURCE_PRODUCTION_RATES, RESOURCE_CAPACITIES, defenderTowerBonus, DEFENDER_ATTACK_BONUS, STRONGHOLD_BONUSES, STRUCTURE_RANGE } from "../../../config/MapRoom3Config.js";
import { WorldMapCell } from "../../../database/models/worldmapcell.model.js";
import { getDefenderCoords, isDefensiveStructure } from "../../../services/maproom/v3/getDefenderCoords.js";
import { mr3WildGen } from "../../../services/maproom/v3/mr3Wild.js";
import { isMr3BaseId } from "../../../services/maproom/v3/mr3Layouts.js";
import { getHexDistance } from "../../../services/maproom/v3/getHexNeighborOffsets.js";
import { Status } from "../../../enums/StatusCodes.js";
import { ClientSafeError } from "../../../middleware/clientSafeError.js";
import { baseModeView } from "./modes/baseModeView.js";
import { baseModeBuild } from "./modes/baseModeBuild.js";
import { baseModeAttack, mr3FarAttack } from "./modes/baseModeAttack.js";
import { infernoModeDescent } from "./modes/infernoModeDescent.js";
import { infernoModeView } from "./modes/infernoModeView.js";
import { infernoModeAttack } from "./modes/infernoModeAttack.js";
import { infernoModeBuild } from "./modes/infernoModeBuild.js";
import { validateAttack } from "../../../services/maproom/validateAttack.js";
import { clearMr3Army, noteMr3Army } from "../../../services/anticheat/mr3Checks.js";
import { noteAttackHousing } from "../../../services/anticheat/progressChecks.js";
import { BaseLoadSchema } from "../../../schemas/BaseLoadSchema.js";
import { discordAgeErr } from "../../../errors/errors.js";
import { EnumBaseRelationship } from "../../../enums/EnumBaseRelationship.js";
import { canAttack } from "../../../services/base/canAttack.js";
import { isTestMode } from "../../../services/admin/testMode.js";
import { createMR1Tribes } from "../../../services/maproom/v1/createMR1Tribes.js";
import { MR1_TRIBES } from "../../../enums/Tribes.js";
import { MR1_TRIBE_IDS } from "../../../game-data/tribes/v1/index.js";
import { calculateBaseLevel } from "../../../services/base/calculateBaseLevel.js";
import { RESOURCE_KEYS } from "../../../services/base/updateResources.js";
import { mapSaveData } from "../../../services/base/mapSaveData.js";
import { clearExpiredStoreItems } from "../../../services/base/clearExpiredStoreItems.js";
import { extractTownHall } from "../../../utils/extractTownHall.js";
import { getChatChannel, getOrCreateChatToken } from "../../../chat/chatChannels.js";
import { allianceBannerOf, bannerOf } from "../../../services/alliance/allianceCrest.js";
import { getAlliancePage } from "../../../services/alliance/allianceData.js";
import { runningPowerups } from "../../../services/alliance/powerups.js";
import { mr3Perks } from "../../../services/maproom/v3/mr3Powerups.js";
import { cellRelationship, findRelationships } from "../../../services/alliance/relationships.js";
import { INFERNO_CHAT_CHANNEL } from "../../../config/ChatConfig.js";
import { underworldConfig } from "../../../config/UnderworldConfig.js";
import { cellHeight } from "../../../services/maproom/v2/underworld.js";
import { infernoOnlyConfig } from "../../../config/InfernoOnlyConfig.js";
import { AlliancePowerupType } from "../../../enums/Alliance.js";
import { daveForYard } from "../../../services/yard/dave.js";
import { helpedBy, pendingHelp, yardHelpEnabled } from "../../../services/yard/yardHelp.js";
import { terrainEnabled, terrainOf, terrainsFor } from "../../../services/yard/terrain.js";
import { listPets, petsEnabled, petsForGame, petsInfo } from "../../../services/pets/pets.js";
import { shopEnabled, shopOf, shopView, statueOf, takeShopNotices, treatsUntil } from "../../../services/shop/ioShop.js";
import { replayYard, startReplay } from "../../../services/replays/replays.js";
import { liveAttacksOn, liveWatchFor, noteLiveAttack } from "../../../services/replays/liveAttacks.js";
import { permissionErr } from "../../../errors/errors.js";
import { logAttackViolation } from "../../../services/base/reportManager.js";
import { designInfo, endTryIt, isDesignBaseId, parseDesignBaseId, tryItYard } from "../../../services/admin/designs.js";
import { isTdBaseId, parseTdBaseId, tdInfo } from "../../../services/td/hellgate.js";
import { td2Info } from "../../../services/td/hellgate2.js";
import { isSiegeBaseId, siegeYard } from "../../../services/arcade/siege.js";
import { isAdmin } from "../../../services/admin/admin.js";
import { withYardLock } from "../../../services/maproom/yardLock.js";
import { ioMr3Bank, ioMr3Target, isMr3StructureWmid, mr3Allowed, mr3ArmyStrongholds, mr3Bought, mr3Refusal, mr3TribeWmid } from "../../../services/maproom/v3/ioMr3.js";

type Stronghold = { level: number; cell?: { x: number; y: number } | null };

const STRONGHOLD_FIELDS = ["level", "cell.x", "cell.y"] as const;

const LEGACY_INFERNO_MODES = new Set<string>([
  BaseMode.IBUILD, BaseMode.IATTACK, BaseMode.IWMATTACK, BaseMode.IDESCENT,
  BaseMode.IVIEW, BaseMode.IHELP, BaseMode.IWMVIEW,
]);

const INFERNO_SAVE_MODES = new Set<string>([BaseMode.IBUILD, BaseMode.IATTACK, BaseMode.IWMATTACK]);

/**
 * Controller responsible for loading base modes based on the user's request.
 *
 * @param {Context} ctx - The Koa context object.
 * @returns {Promise<void>} A promise that resolves when the base load process is complete.
 * @throws Will throw an error if the base load process fails.
 */
/** (16 October, bug reports #96, #97) the loads that may make a yard on the spot: one at a time per yard (yardLock.ts). */
const YARD_MAKING_MODES = new Set<string>([BaseMode.VIEW, BaseMode.ATTACK, BaseMode.WMVIEW, BaseMode.WMATTACK]);

export const baseLoad: KoaController = async (ctx) => {
  const body = (ctx.request.body ?? {}) as Record<string, unknown>;
  const baseid = String(body.baseid ?? "");
  if (baseid && YARD_MAKING_MODES.has(String(body.type ?? ""))) return withYardLock(baseid, () => baseLoadOne(ctx));
  return baseLoadOne(ctx);
};

const baseLoadOne: KoaController = async (ctx) => {
  const user: User = ctx.authUser;
  const { baseid, type: sentType, mapversion, attackData, attackcost } = BaseLoadSchema.parse(ctx.request.body);
  // (Inferno-only, 19 December, the overnight hunt: the game sends Map Room 3's attacks as "attack"; one sent as
  // "wmattack" was the same attack without the defenders' tower bonus and the far attack's no-catapult rule) the same
  const type = infernoOnlyConfig.enabled && sentType === BaseMode.WMATTACK && mapversion === MapRoomVersion.V3 ? BaseMode.ATTACK : sentType;
  // Inferno-only: an attack replay's yard, as it was when the attack began (view mode, the replay's key)
  const replayKey = infernoOnlyConfig.enabled && type === BaseMode.VIEW ? String((ctx.request.body as Record<string, unknown>)?.replay ?? "").slice(0, 24) : "";
  let replayView: Awaited<ReturnType<typeof replayYard>> | null = null;

  // Inferno-only: the main yard *is* the inferno yard. The legacy inferno realm (separate
  // save, descent, MR1-style inferno map) does not exist, so its load modes are refused.
  if (infernoOnlyConfig.enabled && LEGACY_INFERNO_MODES.has(type)) throw permissionErr();

  // A Moloch's Gauntlet yard is only ever attacked, from the Gauntlet (services/events/gauntlet.ts): no
  // viewing it, no inferno attack on it (that would skip counting the attempt).
  if (isGauntletBaseId(baseid) && type !== BaseMode.ATTACK && type !== BaseMode.WMATTACK) throw permissionErr();

  // A Designer draft (services/admin/designs.ts) is only ever opened, in build mode, by the admin it belongs to.
  // (QoL #416: or attacked by them, as a wild monster yard (wmattack), while test mode is on: the Designer's "Try it")
  if (isDesignBaseId(baseid) && (!(type === BaseMode.BUILD || (type === BaseMode.WMATTACK && (await isTestMode(user)))) || !isAdmin(user) || parseDesignBaseId(baseid)!.userid !== user.userid))
    throw permissionErr();
  // (QoL #416: the draft opened again in build mode: a Try it on it is over, and its saves are taken again)
  if (isDesignBaseId(baseid) && type === BaseMode.BUILD) await endTryIt(user.userid);

  // A Siege yard (the Devil's Arcade, services/arcade/siege.ts) is only ever attacked, by its player, from the arcade.
  if (isSiegeBaseId(baseid) && type !== BaseMode.ATTACK && type !== BaseMode.WMATTACK) throw permissionErr();

  // A Hellgate Defense run's yard (services/td/hellgate.ts) is only ever opened, in build mode, by its player.
  if (isTdBaseId(baseid) && (type !== BaseMode.BUILD || parseTdBaseId(baseid)!.userid !== user.userid)) throw permissionErr();

  await postgres.em.populate(user, INFERNO_SAVE_MODES.has(type) ? ["save", "infernosave"] : ["save"]);

  let baseSave: Save | null = null;

  switch (type) {
    case BaseMode.BUILD:
      baseSave = await baseModeBuild(user, baseid);
      redis.setex(`last-seen:main:${user.userid}`, 120, getCurrentDateTime().toString());
      break;

    case BaseMode.VIEW:
    case BaseMode.IVIEW:
      if (replayKey) {
        // (any yard the replay was of, wherever it is now: the replay says what it looked like)
        replayView = await replayYard(user, replayKey).catch(() => null);
        // (13 October: an imported replay names any base id: a Designer draft or a Hellgate run is still its owner's only)
        if (replayView && (isDesignBaseId(replayView.baseid) || isTdBaseId(replayView.baseid))) replayView = null;
        baseSave = replayView ? await postgres.em.findOne(Save, { baseid: replayView.baseid }) : null;
        if (!baseSave) {
          ctx.status = Status.OK;
          ctx.body = { error: replayView ? "That yard is gone, so its replay can't be shown." : "That replay isn't here any more." };
          return;
        }
        break;
      }
      // (Inferno-only: Map Room 3's yards for those who have it: services/maproom/v3/ioMr3.ts)
      if (infernoOnlyConfig.enabled && mapversion === MapRoomVersion.V3 && !(await mr3Allowed(user))) throw mr3Refusal("Map Room 3 isn't open yet.");
      baseSave = await baseModeView(baseid, mapversion, user.save!.worldid, user);
      break;

    case BaseMode.ATTACK:
      if (!ctx.meetsDiscordAgeCheck) throw discordAgeErr();
      await refuseMr3PlaceOffMr3(user, baseid, mapversion);

      // (Inferno-only: Map Room 3's attack payment can't come from an Inferno game: services/anticheat)
      if (!isGauntletBaseId(baseid) && !isSiegeBaseId(baseid) && !(await checkAttackLoad(user, mapversion, attackcost, baseid))) throw permissionErr();
      await validateAttack(user, attackData, mapversion);
      // Moloch's Gauntlet (services/events/gauntlet.ts): the player's own ladder yard, not a map cell.
      baseSave = isGauntletBaseId(baseid)
        ? await gauntletAttack(user, baseid, await isTestMode(user))
        : isSiegeBaseId(baseid)
          ? await siegeYard(user, baseid).catch(() => {
              throw permissionErr();
            })
          : await baseModeAttack({ user, baseid, mapversion, attackCost: attackcost });
      // (Inferno-only, 19 December: what the attack listed, for its takeover's check: services/anticheat/mr3Checks.ts)
      // (and the attacker's housing, for its saves' updates: progressChecks.ts applyMonsterUpdate)
      if (infernoOnlyConfig.enabled) await noteAttackHousing(user.userid, baseid);
      if (infernoOnlyConfig.enabled && mapversion === MapRoomVersion.V3) {
        // (20 December, the user's: the strongholds whose reach covers the target lend their armies, as the game was
        // told by worldmapv3/ioarmy; an attack past every reach has the main yard's alone)
        let strongholds: string[] = [];
        try {
          const at = await ioMr3Target(user, user.save!, baseSave as Save, baseid);
          strongholds = (await mr3ArmyStrongholds(user.userid, String(user.save!.worldid), at.x, at.y)).map((h) => h.baseid);
          // (21 December: and those this attack paid to bring in range: baseModeAttack, mr3Bought)
          strongholds = [...new Set([...strongholds, ...(await mr3Bought(user.userid, baseid)).ext])];
        } catch {
          strongholds = [];
        }
        await noteMr3Army(user.userid, baseid, attackData, strongholds).catch(() => null);
      }
      else if (infernoOnlyConfig.enabled) await clearMr3Army(user.userid, baseid);
      break;

    case BaseMode.IDESCENT:
      baseSave = await infernoModeDescent(user);
      break;

    case BaseMode.IBUILD:
      baseSave = await infernoModeBuild(user);
      break;

    case BaseMode.IWMVIEW:
      baseSave = await infernoModeView(user, baseid);
      break;

    case BaseMode.IATTACK:
      if (!ctx.meetsDiscordAgeCheck) throw discordAgeErr();

      await validateAttack(user, attackData, mapversion);
      baseSave = await infernoModeAttack(user, baseid);
      if (infernoOnlyConfig.enabled) await clearMr3Army(user.userid, baseid);
      if (infernoOnlyConfig.enabled) await noteAttackHousing(user.userid, baseid);
      break;

    case BaseMode.IWMATTACK:
      if (!ctx.meetsDiscordAgeCheck) throw discordAgeErr();
      
      await validateAttack(user, attackData, mapversion);
      baseSave = await infernoModeAttack(user, baseid);
      if (infernoOnlyConfig.enabled) await clearMr3Army(user.userid, baseid);
      if (infernoOnlyConfig.enabled) await noteAttackHousing(user.userid, baseid);
      break;

    case BaseMode.WMVIEW:
      await refusePlayerYardAsWild(baseid);
      await refuseMr3PlaceOffMr3(user, baseid, mapversion);
      if (infernoOnlyConfig.enabled && mapversion === MapRoomVersion.V3 && !(await mr3Allowed(user))) throw mr3Refusal("Map Room 3 isn't open yet.");
      baseSave = await baseModeView(baseid, mapversion, user.save!.worldid, user);
      break;

    case BaseMode.WMATTACK:
      if (!ctx.meetsDiscordAgeCheck && !MR1_TRIBE_IDS.has(baseid)) throw discordAgeErr();
      await refusePlayerYardAsWild(baseid);
      await refuseMr3PlaceOffMr3(user, baseid, mapversion);

      // (Inferno-only: Map Room 3's attack payment can't come from an Inferno game: services/anticheat)
      if (!isGauntletBaseId(baseid) && !isSiegeBaseId(baseid) && !(await checkAttackLoad(user, mapversion, attackcost, baseid))) throw permissionErr();
      await validateAttack(user, attackData, mapversion);
      baseSave = isGauntletBaseId(baseid)
        ? await gauntletAttack(user, baseid, await isTestMode(user))
        : isSiegeBaseId(baseid)
          ? await siegeYard(user, baseid).catch(() => {
              throw permissionErr();
            })
          : isDesignBaseId(baseid)
            ? // (QoL #416: the Designer's "Try it": the admin's draft as a wild monster yard of nobody's, read and changed
              // apart, never written; no attack record, no map cell: services/admin/designs.ts tryItYard)
              await tryItYard(user, baseid, true).catch(() => {
                throw permissionErr();
              })
            : await baseModeAttack({ user, baseid, mapversion, attackCost: attackcost });
      if (infernoOnlyConfig.enabled) await clearMr3Army(user.userid, baseid);
      if (infernoOnlyConfig.enabled) await noteAttackHousing(user.userid, baseid);
      break;

    default:
      // (18 October: a type the game never sends is the request's fault: 400, not a server bug)
      throw new ClientSafeError({ message: `That kind of yard load isn't known (${String(type).slice(0, 20)}).`, status: Status.BAD_REQUEST, data: {}, isClientFriendly: true });
  }

  // (19 December, the overnight hunt: a Map Room 3 place that has nothing there (an empty or off-map cell): said, not a 500)
  if (!baseSave && infernoOnlyConfig.enabled && isMr3BaseId(baseid))
    throw new ClientSafeError({ message: "There's nothing there to attack any more. Close the map and open it again.", status: Status.CONFLICT, data: {}, isClientFriendly: true });
  if (!baseSave) throw new Error("Base save not found.");

  const userSave = user.save!;
  const isOwner = user.userid === baseSave.userid;
  const isInferno = baseSave.type === BaseType.INFERNO;
  const isAttack = ATTACK_MODES.has(type);

  // The client always reports map version 1 on the first load of a session, before the response has
  // told it otherwise. Inferno-only accounts are never on Map Room 1, so no MR1 tribes for them.
  if (type === BaseMode.BUILD && mapversion === MapRoomVersion.V1 && !infernoOnlyConfig.enabled) {
    userSave.level = calculateBaseLevel(userSave.points, userSave.basevalue);
    
    const mr1Tribes = await createMR1Tribes(userSave, MR1_TRIBES);
    const wmstatus = new Map(userSave.wmstatus.map((status) => [status[0], status]));

    mr1Tribes.forEach((tribe) => wmstatus.set(tribe[0], tribe));
    userSave.wmstatus = [...wmstatus.values()];
    
    postgres.em.persist(userSave);
    await postgres.em.flush();
  }

  if (isOwner && clearExpiredStoreItems(baseSave)) {
    postgres.em.persist(baseSave);
    await postgres.em.flush();
  }

  // Inferno-only: the owner coming home heals whoever survived the raids (see defenderHealth.ts).
  if (infernoOnlyConfig.enabled && isOwner && type === BaseMode.BUILD && healDefenders(baseSave)) {
    postgres.em.persist(baseSave);
    await postgres.em.flush();
  }

  // (Inferno-only, 20 October: Trick or Treat over, its Mini-Pumpkins put in the main yard's storage, once: said to the
  // game by the flag io_tot_gift)
  const totGift =
    infernoOnlyConfig.enabled && isOwner && type === BaseMode.BUILD && baseSave.basesaveid === user.save?.basesaveid
      ? await giftTotPumpkins(user, baseSave).catch((err) => {
          logger.error(`Trick or Treat: Mini-Pumpkins not given to '${user.username}': ${err}`);
          return 0;
        })
      : 0;

  const filteredSave = await mapSaveData(baseSave, user);
  // Inferno-only has no tutorial (it is an overworld walkthrough); production would otherwise send stage 0.
  const isTutorialEnabled = devConfig.skipTutorial || infernoOnlyConfig.enabled ? 205 : filteredSave.tutorialstage;

  const flags = getFlags();
  // Version control: a client that was already running learns here that a newer one was published.
  flags.io_build = getRequiredBuild();
  // Invite link, login streak, admin button, announcement (also sent with every updatesaved poll).
  // (Hell Freezes Over starts, or moves to its next day, only on the player's own main yard: not an outpost or a design)
  const mainYard = isOwner && type === BaseMode.BUILD && baseSave.basesaveid === user.save?.basesaveid;
  const facts = await addPlayerFlags(flags, user, isOwner && type === BaseMode.BUILD, mainYard);
  if (referralsEnabled() && isOwner && type === BaseMode.BUILD) {
    // Any one-time referral notice waiting for the player.
    flags.io_notice = await takeReferralNotice(user);
  }
  if (totGift > 0) flags.io_tot_gift = totGift;
  flags.discordOldEnough = Number(ctx.meetsDiscordAgeCheck);

  const townHall = extractTownHall(userSave.buildingdata || {});

  flags.maproom2 = userSave.mr2upgraded || (townHall && townHall.l >= 6) ? 1 : 0;
  flags.mr2upgraded = userSave.mr2upgraded ? 1 : 0;

  if (infernoOnlyConfig.enabled) {
    flags.maproom2 = 1;
    flags.mr2upgraded = 1;
    // (15 December: Map Room 3's button, for admins and moderators, and everyone once it is open: services/maproom/v3/ioMr3.ts)
    (flags as Record<string, unknown>).io_mr3 = (await mr3Allowed(user)) ? 1 : 0;
  }

  let totalResourceRate = 0;
  let totalResourceCapacity = 0;
  let totalStrongholdBonus = 0;
  let defendersHeld = 0;
  let defendersWild = false;
  // (18 December, the user's: the defenders round the attacked place that the attacker holds)
  let attackerDefenders = 0;

  if (mapversion === MapRoomVersion.V3) {
    // Sum production rate and storage capacity from all player-owned MR3 resource outposts.
    // (Inferno-only: never here, where the game isn't on Map Room 3 for its own yard: ioMr3Bank, below)
    if (isOwner && !isInferno && !infernoOnlyConfig.enabled) {
      const resourceOutposts = await postgres.em.find(
        Save,
        {
          saveuserid: user.userid,
          type: BaseType.OUTPOST,
          wmid: EnumYardType.RESOURCE,
        },
        { fields: ["level"] },
      );

      for (const { level } of resourceOutposts) {
        totalResourceRate += RESOURCE_PRODUCTION_RATES[level];
        totalResourceCapacity += RESOURCE_CAPACITIES[level];
      }

      // Auto-bank calculates and applies resources accumulated since the player's last session.
      if (type === BaseMode.BUILD && totalResourceRate > 0) {
        const now = getCurrentDateTime();
        const lastAccumulated = userSave.buildingresources?.t;

        if (lastAccumulated) {
          const elapsed = now - lastAccumulated;
          const accumulated = Math.floor(totalResourceRate * elapsed);

          if (accumulated > 0 && userSave.resources) {
            for (const resource of RESOURCE_KEYS)
              userSave.resources[resource] += accumulated;
          }
        }

        userSave.buildingresources!.t = now;
        postgres.em.persist(userSave);
        await postgres.em.flush();
      }
    }

    // Strongholds boost the attacker's monsters (their speed since 18 December, the user's "Change stronghold monster
    // damage bonus to now be monster speed bonus 10/20/30%"; their damage before), but only if the target cell falls
    // within their attack range.
    // (18 December, the user's "Remove the tower damage bonus from strongholds - defenders control this now": no
    // longer the defender's towers: DEFENDER_TOWER_BONUS, io_mr3_defenders, below)
    if (type === BaseMode.ATTACK && baseSave.cell) {
      // (18 December: a yard saved before has its cell as a bare reference, its place not loaded: the bonus was had only
      // on a place's first attack. Looked up by its yard, as the defenders below)
      const targetCell: WorldMapCell =
        typeof baseSave.cell.x === "number" && typeof baseSave.cell.y === "number"
          ? baseSave.cell
          : ((await postgres.em.findOne(WorldMapCell, { baseid: baseSave.baseid, map_version: MapRoomVersion.V3 })) ?? baseSave.cell);

      const [attackerStrongholds] = await Promise.all([
        postgres.em.find(
          Save,
          {
            saveuserid: user.userid,
            type: BaseType.OUTPOST,
            wmid: EnumYardType.STRONGHOLD,
          },
          { populate: ["cell"], fields: STRONGHOLD_FIELDS },
        ),
      ]);

      const moreReach = attackerStrongholds.length ? (await mr3Perks(user.userid)).reach : 0;

      const strongholdBonus = (strongholds: Stronghold[]) => {
        let bonus = 0;

        for (const { level, cell } of strongholds) {
          const distance = cell && getHexDistance(cell.x, cell.y, targetCell.x, targetCell.y);
            
          // (Inferno-only, 18 December, the user's "the stronghold speed bonus does not stack and if there are
          // conflicting numbers it simply uses the higher of the two": the best one in range, not their sum)
          // (22 December: the alliance's Declare War: 2 cells further)
          if (distance && distance <= STRUCTURE_RANGE[EnumYardType.STRONGHOLD][level] + moreReach)
            bonus = infernoOnlyConfig.enabled ? Math.max(bonus, STRONGHOLD_BONUSES[level] ?? 0) : bonus + STRONGHOLD_BONUSES[level];
        }
        return bonus;
      };

      // (Inferno-only: never on a player's yard, the user's #22: only Map Room 3's structures)
      const playersYard = infernoOnlyConfig.enabled && baseSave.type === BaseType.MAIN;
      totalStrongholdBonus = playersYard ? 0 : strongholdBonus(attackerStrongholds);
    }
  }

  // (17 December, the user's: each defender its holder holds round an attacked resource outpost or stronghold adds
  // DEFENDER_TOWER_BONUS to its towers' damage: io_mr3_defenders, below)
  if (mapversion === MapRoomVersion.V3 && !isOwner && type === BaseMode.ATTACK) {
    // (17 December: looked up by its yard: the save's cell isn't always loaded with it)
    const attackedCell = await postgres.em.findOne(WorldMapCell, { baseid: baseSave.baseid, map_version: MapRoomVersion.V3 });

    if (attackedCell?.uid && isDefensiveStructure(attackedCell.base_type)) {
      const defenderCoords = getDefenderCoords(attackedCell.x, attackedCell.y, attackedCell.base_type);

      const defenderCells = await postgres.em.find(WorldMapCell, {
        $and: [
          { $or: defenderCoords.map(([x, y]) => ({ x, y })) },
          { base_type: EnumYardType.FORTIFICATION },
          { uid: attackedCell.uid },
          { map_version: MapRoomVersion.V3 },
          { world: user.save!.worldid },
        ],
      });

      // (three at most: the defenders round it held by its holder)
      defendersHeld = Math.min(3, defenderCells.length);
      // (18 December, the user's: those round it the attacker holds: +10% to the attacker's monsters' damage each)
      attackerDefenders = Math.min(
        3,
        await postgres.em.count(WorldMapCell, {
          $and: [
            { $or: defenderCoords.map(([x, y]) => ({ x, y })) },
            { base_type: EnumYardType.FORTIFICATION },
            { uid: user.userid },
            { map_version: MapRoomVersion.V3 },
            { world: user.save!.worldid },
          ],
        }),
      );
    } else if (infernoOnlyConfig.enabled && !attackedCell?.uid && isMr3BaseId(baseSave.baseid)) {
      // (Inferno-only, 17 December, the user's "all of the defenders that are around wild monsters outpost currently -
      // change the ownership of those defenders to the outpost they are around": a wild resource outpost or stronghold
      // holds its own defenders, those no player has taken: each adds the same to its towers. Its place from its base
      // id, the map's last six digits)
      const id = String(baseSave.baseid);
      const x = Number(id.slice(-6, -3));
      const y = Number(id.slice(-3));
      const place = mr3WildGen(user.save!.worldid, x, y);
      if (place && (place.type === EnumYardType.RESOURCE || place.type === EnumYardType.STRONGHOLD)) {
        const ring = getDefenderCoords(x, y, place.type).filter(([dx, dy]) => mr3WildGen(user.save!.worldid, dx, dy)?.type === EnumYardType.FORTIFICATION);
        const taken = ring.length
          ? await postgres.em.count(WorldMapCell, {
              $and: [
                { $or: ring.map(([dx, dy]) => ({ x: dx, y: dy })) },
                { base_type: EnumYardType.FORTIFICATION },
                { uid: { $gt: 0 } },
                { map_version: MapRoomVersion.V3 },
                { world: user.save!.worldid },
              ],
            })
          : 0;
        defendersHeld = Math.max(0, Math.min(3, ring.length - taken));
        defendersWild = true;
        // (18 December, the user's: those of its taken by the attacker: +10% to the attacker's monsters' damage each)
        attackerDefenders = ring.length
          ? Math.min(
              3,
              await postgres.em.count(WorldMapCell, {
                $and: [
                  { $or: ring.map(([dx, dy]) => ({ x: dx, y: dy })) },
                  { base_type: EnumYardType.FORTIFICATION },
                  { uid: user.userid },
                  { map_version: MapRoomVersion.V3 },
                  { world: user.save!.worldid },
                ],
              }),
            )
          : 0;
      }
    }
  }

  // Admin test mode attacks any yard (practice attacks, services/admin/testMode.ts).
  const attackAllowed = (await isTestMode(user)) || canAttack(userSave, baseSave, mapversion);

  let baseOwner;

  if (isOwner) {
    baseOwner = user;
  } else {
    baseOwner = await postgres.em.findOne(
      User,
      { userid: baseSave.userid },
      { fields: ["pic_square", "alliance_id"] }
    );
  }

  const avatar = baseOwner?.pic_square;
  let chattoken: string | undefined;
  let chatchannel: string | undefined;

  if (isOwner) {
    chattoken = await getOrCreateChatToken(user.userid);
    chatchannel = isInferno ? INFERNO_CHAT_CHANNEL : getChatChannel(userSave.mapversion);
  }

  const isOwnMainYard = isOwner && !isInferno;
  const isOverworldAttack = isAttack && !isInferno;

  const ownerAllianceId = isInferno ? 0 : (baseOwner?.alliance_id ?? 0);
  const flaggedAlliances = ownerAllianceId ? [ownerAllianceId] : [];
  
  const stances = await findRelationships(user.alliance_id, flaggedAlliances);

  const { alliance, powerups } = isOwnMainYard ? await getAlliancePage(user) : { alliance: null, powerups: [] };

  const attpowerups = isOverworldAttack ? await runningPowerups(user.alliance_id) : [];
  // Inferno-only (26 October, the user's: "Make sure that every alliance power up ... actually works"): attacking another
  // player's yard, its alliance's running Armament (towers' and blocks' hit points, traps' damage), for the attacker's
  // game, which plays the defence. It was only ever sent to the yard's owner, so it never defended against anyone.
  const defpowerups =
    infernoOnlyConfig.enabled && isOverworldAttack && ownerAllianceId && ownerAllianceId !== user.alliance_id
      ? (await runningPowerups(ownerAllianceId)).filter((p) => p.id === AlliancePowerupType.ARMAMENT)
      : [];

  const relationship = isOwnMainYard
    ? EnumBaseRelationship.SELF
    : cellRelationship(user.alliance_id, ownerAllianceId, stances);

  if (infernoOnlyConfig.enabled && filteredSave.stats && typeof filteredSave.stats === "object")
    (filteredSave.stats as Record<string, unknown>).inferno = 0;

  const response: Record<string, unknown> = {
    ...filteredSave,
    relationship,
    canattack: attackAllowed,
    flags,
    worldsize: WORLD_SIZE,
    error: 0,
    id: filteredSave.basesaveid,
    storeitems: storeItems,
    tutorialstage: isTutorialEnabled,
    currenttime: getCurrentDateTime(),
    pic_square: avatar,
    chatservers: [process.env.CHAT_WS_HOST!],
    ...(isAttack && { attpowerups }),
    ...(defpowerups.length ? { io_defpowerups: defpowerups } : {}),
    ...(isOwner && {
      chatenabled: 1,
      chattoken,
      chatchannel,
      ...(alliance && { alliancedata: alliance }),
      powerups,
    }),
  };

  // (Inferno-only: never: one's own Map Room 3 place opened to build in (18 December) would get the stock game's
  // autobank and capacity buffs at nought; the Inferno's own are ioMr3Bank's)
  if (isOwner && !isInferno && mapversion === MapRoomVersion.V3 && !infernoOnlyConfig.enabled) {
    response.player = { buffs: { 2: totalResourceRate, 10: totalResourceCapacity } };
  }

  // (18 December, the user's: no catapult attacking past reach on Map Room 3: the game takes the catapult away)
  if (infernoOnlyConfig.enabled && type === BaseMode.ATTACK && mapversion === MapRoomVersion.V3 && mr3FarAttack(user.userid, String(baseid))) {
    (response as Record<string, unknown>).io_mr3_far = 1;
  }

  if (defendersHeld > 0) {
    (response as Record<string, unknown>).io_mr3_defenders = { count: defendersHeld, towers: defenderTowerBonus(defendersHeld), wild: defendersWild ? 1 : 0 };
  }

  // Inferno-only Map Room 3: the owner's resource cells' production banked, and their storage, for the game (the user's
  // #20, #21: services/maproom/v3/ioMr3.ts, ioMr3Bank)
  if (infernoOnlyConfig.enabled && isOwnMainYard) {
    const eco = type === BaseMode.BUILD ? await ioMr3Bank(user, userSave).catch(() => null) : null;
    if (eco) {
      response.io_mr3 = { perhour: eco.perHour, storage: eco.storage, cells: eco.cells };
      if (userSave.resources) response.resources = { ...(response.resources as object), ...userSave.resources };
    }
  }

  // Inferno-only Map Room 3 (services/maproom/v3/ioMr3.ts): a Map Room 3 structure is an Inferno tribe's yard to the
  // game (tribeSaveV3), which knows tribes by their wmid; the save keeps the structure's own
  if (infernoOnlyConfig.enabled && isMr3StructureWmid(Number(baseSave.wmid))) response.wmid = mr3TribeWmid(baseSave.baseid);
  // (19 December, admintester's #219/#220: the kind of Map Room 3 place it is (102 resource outpost, 103 stronghold, 104
  // defender), whoever loads it: its yard's size and the Yard Planner's slots go by it)
  if (infernoOnlyConfig.enabled && isMr3StructureWmid(Number(baseSave.wmid))) (response as Record<string, unknown>).io_mr3_kind = Number(baseSave.wmid);

  // Inferno-only: a Moloch stronghold tells the client how much its silos and hall may pay out.
  if (infernoOnlyConfig.enabled && baseSave.type === BaseType.TRIBE && baseSave.wmid === MOLOCH_WMID) {
    const caps = infernoOnlyConfig.moloch.lootCaps[baseSave.level] ?? underworldConfig.lootCaps[baseSave.level];
    if (caps) response.io_lootcap = { silo: caps.silo, hall: caps.hall };
  }

  if (type === BaseMode.ATTACK && mapversion === MapRoomVersion.V3) {
    // (18 December, the user's: the strongholds' bonus is the monsters' speed (12); the defenders round the place
    // attacked that the attacker holds add to their damage (5))
    const buffs: Record<number, number> = {};
    if (totalStrongholdBonus > 0) buffs[12] = totalStrongholdBonus;
    if (attackerDefenders > 0) buffs[5] = attackerDefenders * DEFENDER_ATTACK_BONUS;
    if (Object.keys(buffs).length) response.attackingplayer = { buffs };
  }

  // Inferno-only: the cheat detector notes what the yard attacked holds, the most its loot can be (services/anticheat/lootChecks.ts)
  if (isAttack && !replayView && !isGauntletBaseId(baseSave.baseid) && !isSiegeBaseId(baseSave.baseid)) await notePool(user, baseSave, response);

  // Inferno-only: an attack replay shows the yard as it was when the attack began, with no monsters of its own (the
  // recording has the battle's), and the attack on another player's yard starts its replay (services/replays).
  if (replayView) {
    response.buildingdata = replayView.yard.buildingdata ?? {};
    response.buildinghealthdata = replayView.yard.buildinghealthdata ?? {};
    response.mushrooms = replayView.yard.mushrooms ?? {};
    response.monsters = {};
    response.champion = null;
    const view: Record<string, unknown> = { key: replayKey };
    response.io_replay_view = view;
    // (1 December, 72's #78: "replay is showing the wrong underhall and yard background") what the game needs to show
    // the yard as it looks: a wild yard's tribe (its Under Hall), and an outpost's or wild yard's cell height (its
    // ground; a main yard's chosen ground is io_terrain, and its owner's looks io_dave, below, as for any load)
    // (1 December, 72's #86: "wild yards only display your own yards settings for underhall") the tribe as the replay
    // has it (a wild yard taken over since is its taker's outpost now), and the yard's name then
    const wasWmid = replayView.tribe ? replayView.wmid || (baseSave.type === BaseType.TRIBE ? Number(baseSave.wmid) || 0 : 0) : 0;
    if (wasWmid > 0) view.wmid = wasWmid;
    if (replayView.defenderName) response.name = replayView.defenderName;
    // (19 December, the pre-launch list's #47: not a Map Room 3 place's: its x and y are Map Room 3's, and Map Room 2's
    // cell there gave it another ground; Map Room 3's places stand on lava, as when they are attacked)
    if (baseSave.type !== BaseType.MAIN && baseSave.worldid && !isMr3BaseId(baseSave.baseid)) {
      const id = String(baseSave.baseid);
      const x = parseInt(id.slice(-6, -3), 10);
      const y = parseInt(id.slice(-3), 10);
      if (Number.isInteger(x) && Number.isInteger(y)) view.height = cellHeight(String(baseSave.worldid), x, y);
    }
  } else if (type === BaseMode.ATTACK && !(await isTestMode(user))) {
    const key = await startReplay(user, baseSave);
    // (18 October, the user's: an attack on a player's yard is noted for its player to watch, services/replays/
    // liveAttacks.ts; and when they are playing, the attacker's game sends its recording in short parts at once)
    const defenderOnline = liveAttacksOn() && (baseSave.type === BaseType.MAIN || baseSave.type === BaseType.OUTPOST) && baseSave.saveuserid !== user.userid
      ? Number((await redis.get(`last-seen:main:${baseSave.saveuserid}`).catch(() => null)) ?? 0) >= getCurrentDateTime() - 90
      : false;
    if (key) response.io_replay = { key, rec: 1, ...(defenderOnline ? { live: 1 } : {}) };
    if (!isGauntletBaseId(baseSave.baseid) && !isSiegeBaseId(baseSave.baseid)) await noteLiveAttack(user, baseSave, key);
  }

  // (18 October, the user's) the player's own yard under another player's attack: its game shows the attack instead
  // (the yard can't be played meanwhile: its saves are refused)
  if (type === BaseMode.BUILD && liveAttacksOn()) {
    const watch = await liveWatchFor(user, baseSave);
    if (watch) response.io_watch = watch;
  }

  // (22 December: what the rest says of the yard's owner, read once: services/user/playerFacts.ts)
  const owner = infernoOnlyConfig.enabled && baseSave.type !== "design" ? await readOwnerFacts(Number(baseSave.userid)) : null;

  // Inferno-only: a main yard's pets (services/pets/pets.ts): all of them for its owner (the Pets tab shows the
  // stored ones too), the ones out for anyone else (an attacker, a visitor). Never in an outpost. (Not in a replay.)
  if (petsEnabled() && baseSave.type === BaseType.MAIN && !replayView) {
    const pets = await listPets(baseSave.userid);
    response.io_pets = petsForGame(isOwner ? pets : pets.filter((p) => p.out));
    if (isOwner) response.io_petinfo = await petsInfo(baseSave.userid, facts);
    // (22 October) Pet Treats: until when they do tricks and the zoomies by themselves (services/shop/ioShop.ts)
    response.io_pet_treats = await treatsUntil(Number(baseSave.userid), owner).catch(() => 0);
  }

  // Inferno-only (22 October): the Store's Extras (services/shop/ioShop.ts): the player's own, with their main yard
  // (and, once, gifts from alliance members and what Raid Insurance paid back); and for anyone loading a yard, the
  // champion its Champion Statues show
  if (shopEnabled() && !replayView && baseSave.type !== "design") {
    if (isOwner && baseSave.type === BaseType.MAIN && type === BaseMode.BUILD) {
      const notices = await takeShopNotices(user.userid, owner).catch(() => ({ gifts: [], insurance: null }));
      response.io_shop = shopView(await shopOf(user.userid, undefined, notices.gifts.length || notices.insurance ? null : owner));
      if (notices.gifts.length || notices.insurance) response.io_shop_notices = notices;
    }
    if (Number(baseSave.userid) > 0) response.io_statue = await statueOf(Number(baseSave.userid), owner).catch(() => null);
  }

  // Inferno-only (13 November): the Devil's Contract (services/devil/devilContract.ts). The player's own main yard: the
  // offer (made now if one is due) and what they signed. Any player's main yard or outpost: what its owner's contracts
  // do now (io_devil_yard), for the towers and traps of the game that plays its defence.
  if (devilEnabled() && !replayView && (baseSave.type === BaseType.MAIN || baseSave.type === BaseType.OUTPOST)) {
    if (isOwner && baseSave.type === BaseType.MAIN && type === BaseMode.BUILD) {
      response.io_devil = await devilState(user.userid, owner).catch((err) => {
        logger.error(`Devil's Contract: state for '${user.username}' not read: ${err}`);
        return null;
      });
    }
    const holder = Number(baseSave.saveuserid || baseSave.userid) || 0;
    if (holder > 0) response.io_devil_yard = await devilEffects(holder, owner).catch(() => ({}));
  }

  // Inferno-only: the ground its owner chose for a main yard (the D.A.V.E. Club; services/yard/terrain.ts), for
  // everyone who loads it; and for the owner, the grounds they may choose.
  // (1 December, 72's #78: in a replay too, as its owner has it now)
  if (terrainEnabled() && baseSave.type === BaseType.MAIN && !replayView?.tribe) {
    response.io_terrain = await terrainOf(baseSave.userid, owner);
    if (isOwner && !replayView) response.io_terrains = await terrainsFor(baseSave.userid, facts);
  }

  // Inferno-only (27 November, 72's suggestion): helping out (services/yard/yardHelp.ts): for the owner in build mode,
  // the helps their game hasn't taken yet for this yard; for a visitor, the jobs here they have helped with
  if (yardHelpEnabled() && !replayView && (baseSave.type === BaseType.MAIN || baseSave.type === BaseType.OUTPOST)) {
    const holder = Number(baseSave.saveuserid || baseSave.userid) || 0;
    if (isOwner && type === BaseMode.BUILD) response.io_help = await pendingHelp(user.userid, baseSave.baseid).catch(() => []);
    else if (holder > 0 && holder !== user.userid) response.io_helped = await helpedBy(user.userid, baseSave.baseid).catch(() => []);
  }

  // Inferno-only: its owner's D.A.V.E. Club looks (services/yard/dave.ts): the workers' and the champions', for
  // everyone who loads one of their yards (a main yard or an outpost).
  // (1 December, 72's #78: in a replay too, as its owner has them now: their Under Hall's and walls' looks)
  // (1 December, 72's #86: a replay's, as the yard was then: a tribe's yard none (whoever holds it now), a player's the
  // looks of the player who was attacked)
  const looksOf = replayView ? (replayView.tribe ? 0 : replayView.defenderId || Number(baseSave.userid)) : Number(baseSave.userid);
  if (infernoOnlyConfig.enabled && looksOf > 0 && baseSave.type !== "design") {
    response.io_dave = await daveForYard(looksOf, owner);
  }

  // Inferno-only (16 October): the yard owner's alliance shield, for the Alliance Banner decoration (client
  // IoAllianceBanner): { image, crest }, or null for no alliance
  if (infernoOnlyConfig.enabled && Number(baseSave.userid) > 0 && baseSave.type !== "design") {
    response.io_ally_banner = owner ? bannerOf(owner) : await allianceBannerOf(Number(baseOwner?.alliance_id ?? 0)).catch(() => null);
  }

  // Inferno-only: a Designer draft, so the game shows the design bar and lifts the limits (GLOBAL.ioDesign).
  if (baseSave.type === "design") {
    response.io_design = designInfo(baseSave.baseid);
    // its monsters' levels are the draft's (the Monsters window), not the admin's own Academy's
    response.academy = baseSave.academy ?? {};
  }

  // Inferno-only: a Hellgate Defense run, so the game plays it (GLOBAL.ioTd): the arena, when the run began
  if (baseSave.type === "td") {
    // (Hellgate Defense 2's runs: their map and settings, io_td.v2; services/td/hellgate2.ts)
    response.io_td = (await td2Info(baseSave)) ?? tdInfo(baseSave);
    response.academy = {};
  }

  // Only send descent tribe IDs (201-213) to the client
  if (type === BaseMode.IDESCENT) {
    const wmstatus = (filteredSave.wmstatus ?? []).filter(baseid => baseid[0] >= 201 && baseid[0] <= 213);

    response.resources = filteredSave.iresources;
    response.wmstatus = wmstatus;
  }

  ctx.status = Status.OK;
  ctx.body = response;
};

/**
 * Inferno-only (19 December, the pre-launch list's #1): a Map Room 3 place (its 15-digit id starting with 3) attacked
 * only as Map Room 3's (mapversion 3), so its reach, price, no-catapult rule and the defenders' bonus all apply; a
 * load naming another map with such an id is refused and noted (it went down Map Room 2's checks before).
 */
const refuseMr3PlaceOffMr3 = async (user: User, baseid: string, mapversion: MapRoomVersion | undefined) => {
  if (!infernoOnlyConfig.enabled || !isMr3BaseId(baseid) || mapversion === MapRoomVersion.V3) return;
  await logAttackViolation(user, `Map Room 3 place ${baseid} attacked as map version ${mapversion}`).catch(() => null);
  throw permissionErr();
};

/**
 * Inferno-only (14 December, bug report #100 "yard w OP bdg"): a wild monster yard's load (wmview, wmattack) of an id
 * that is a player's yard, as when a Short Hop moved an outpost off the cell its id names and the map still showed a
 * wild yard there (services/maproom/v2/movedOutposts.ts): refused, where it loaded the player's outpost as a tribe's
 * and the game halted.
 */
const refusePlayerYardAsWild = async (baseid: string) => {
  if (!infernoOnlyConfig.enabled || !/^[0-9]{14,15}$/.test(baseid)) return;
  const own = await postgres.em.findOne(Save, { baseid, type: { $in: [BaseType.MAIN, BaseType.OUTPOST] } }, { fields: ["basesaveid"] });
  if (own)
    throw new ClientSafeError({
      message: "There's no wild monster yard there any more. Close the map and open it again.",
      status: Status.CONFLICT,
      data: {},
      isClientFriendly: true,
    });
};
