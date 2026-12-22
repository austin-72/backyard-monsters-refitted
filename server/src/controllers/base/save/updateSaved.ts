import z from "zod";

import { getFlags } from "../../../game-data/flags.js";
import { addPlayerFlags } from "../../../services/user/playerFlags.js";
import { BaseMode, BaseType } from "../../../enums/Base.js";
import { Status } from "../../../enums/StatusCodes.js";
import { saveFailureErr } from "../../../errors/errors.js";
import { Save } from "../../../database/models/save.model.js";
import { User } from "../../../database/models/user.model.js";
import { postgres, redis } from "../../../server.js";
import { infernoOnlyConfig } from "../../../config/InfernoOnlyConfig.js";
import { getCurrentDateTime } from "../../../utils/getCurrentDateTime.js";
import type { KoaController } from "../../../utils/KoaController.js";
import { baseModeBuild } from "../load/modes/baseModeBuild.js";
import { baseModeView } from "../load/modes/baseModeView.js";
import { infernoModeView } from "../load/modes/infernoModeView.js";
import { extractTownHall } from "../../../utils/extractTownHall.js";
import { mapSaveData, pickKeys, PAGE_REPLY_KEYS } from "../../../services/base/mapSaveData.js";
import { getAlliancePage } from "../../../services/alliance/allianceData.js";
import { visibleCredits } from "../../../services/user/shinyLock.js";
import { isDesignBaseId, parseDesignBaseId } from "../../../services/admin/designs.js";
import { isAdmin } from "../../../services/admin/admin.js";
import { isTdBaseId, parseTdBaseId } from "../../../services/td/hellgate.js";
import { isSiegeBaseId, parseSiegeBaseId } from "../../../services/arcade/siege.js";
import { liveAttacksOn, liveWatchFor } from "../../../services/replays/liveAttacks.js";

const UpdateSavedSchema = z.object({
  type: z.string(),
  version: z.string(),
  lastupdate: z.string(),
  baseid: z.string(),
  mapversion: z.coerce.number(),
});

/**
 * (22 December) What the poll of a player's own yard doesn't read: its reply holds a few numbers (PAGE_REPLY_KEYS), and
 * the whole yard (430 buildings and more, 30 KB of JSON) was unpacked by the database, sent, parsed and copied for a
 * later comparison, every half minute for every player. Not to be used where the yard is written, or shown whole.
 */
const NOT_POLLED = [
  "buildingdata", "buildinghealthdata", "buildingkeydata", "researchdata", "stats", "academy", "rewards", "aiattacks", "monsters",
  "iresources", "lockerdata", "events", "inventory", "monsterbaiter", "loot", "attackreport", "storedata", "coords", "quests",
  "player", "krallen", "siege", "mushrooms", "frontpage", "attackloot", "lootreport", "attackersiege", "monsterupdate",
  "savetemplate", "effects", "homebase", "outposts", "wmstatus", "chatservers", "achieved", "gifts", "sentinvites", "sentgifts",
  "fbpromos", "champion",
] as const satisfies readonly (keyof Save)[];

/** The buildings of a yard read without them (NOT_POLLED). */
const buildingsOf = async (save: Save): Promise<Save["buildingdata"]> => {
  const rows = await postgres.em.getConnection().execute<{ buildingdata: Save["buildingdata"] }[]>(`SELECT buildingdata FROM bym.save WHERE basesaveid = ?`, [save.basesaveid], "all");
  return rows[0]?.buildingdata;
};

/**
 * Controller responsible for handling periodic polling updates from the client every 30 seconds.
 * The update can occur in either "build" or "view" mode, depending on the type sent from the client.
 *
 * @param {object} ctx - The Koa context object.
 * @throws Will throw an error if the save operation fails.
 */
export const updateSaved: KoaController = async (ctx) => {
  const user: User = ctx.authUser;
  const body = UpdateSavedSchema.parse(ctx.request.body);
  const { mapversion } = body;
  let { baseid, type } = body;

  // (22 December: a player in a yard of their own: without the big columns. Any other yard is worked out from the whole
  // of the player's, and the first load, "default", writes it)
  const own = infernoOnlyConfig.enabled && type === BaseMode.BUILD && baseid !== BaseMode.DEFAULT && Boolean(user.save);
  if (own) await postgres.em.findOne(Save, { basesaveid: user.save!.basesaveid }, { exclude: NOT_POLLED as any });
  else await postgres.em.populate(user, ["save"]);

  const userSave = user.save!;
  const worldid = user.save?.worldid;

  // A Hellgate Defense run's yard or a Siege yard (made for one run, deleted when it is recorded): only its
  // player pages it, and gets their own main yard's page (the arena's numbers are the game's own; its yard may
  // be gone by the last page: bug report #77, a 500 after the run ended).
  const runOwner = isTdBaseId(baseid) ? parseTdBaseId(baseid)!.userid : isSiegeBaseId(baseid) ? parseSiegeBaseId(baseid)!.userid : null;
  if (runOwner !== null) {
    if (runOwner !== user.userid || !userSave.baseid) throw saveFailureErr();
    baseid = String(userSave.baseid);
    type = BaseMode.BUILD;
  }

  // (QoL #416: the Designer's "Try it", a practice attack on the admin's own draft, pages as an attack ("attack"):
  // it gets the admin's own main yard's page, as a Siege does above; nothing of the draft is read or written)
  if (isDesignBaseId(baseid) && type === BaseMode.ATTACK && isAdmin(user) && parseDesignBaseId(baseid)!.userid === user.userid && userSave.baseid) {
    baseid = String(userSave.baseid);
    type = BaseMode.BUILD;
  }

  // A Designer draft (services/admin/designs.ts) is its admin's alone, and only in build mode.
  if (isDesignBaseId(baseid) && (type !== BaseMode.BUILD || !isAdmin(user) || parseDesignBaseId(baseid)!.userid !== user.userid))
    throw saveFailureErr();

  let baseSave: Save | null = null;

  switch (type) {
    case BaseMode.BUILD:
      baseSave = await baseModeBuild(user, baseid, own ? { exclude: NOT_POLLED } : {});
      redis.setex(`last-seen:main:${user.userid}`, 120, getCurrentDateTime().toString());
      break;

    case BaseMode.IVIEW:
    case BaseMode.IATTACK:
      baseSave = await infernoModeView(user, baseid);
      break;

    default:
      baseSave = await baseModeView(baseid, mapversion, worldid, user);
      break;
  }

  if (!baseSave) throw saveFailureErr();

  const isOwner = user.userid === baseSave.userid;
  const isInferno = baseSave.type === BaseType.INFERNO;

  const filteredSave = await mapSaveData(baseSave, user);
  const savetime = getCurrentDateTime();

  filteredSave.savetime = savetime;
  filteredSave.id = savetime;

  const flags = getFlags();
  flags.discordOldEnough = Number(ctx.meetsDiscordAgeCheck);

  // (The Town Hall is only looked for when the save isn't on Map Room 2 already: always, inferno-only.)
  flags.maproom2 = userSave.mr2upgraded || (extractTownHall((own ? await buildingsOf(userSave) : userSave.buildingdata) || {})?.l ?? 0) >= 6 ? 1 : 0;
  flags.mr2upgraded = userSave.mr2upgraded ? 1 : 0;

  // Per-player inferno-only flags, or the client loses them with this reply (services/user/playerFlags.ts).
  await addPlayerFlags(flags, user, isOwner && type === BaseMode.BUILD);

  const credits = visibleCredits(user, userSave.credits);

  const isOwnMainYard = isOwner && !isInferno;
  
  const { alliance, powerups } = isOwnMainYard ? await getAlliancePage(user) : { alliance: null, powerups: null };

  // (18 October, the user's) the player's own yard under another player's attack: its game shows the attack
  // (services/replays/liveAttacks.ts)
  const watch = type === BaseMode.BUILD && liveAttacksOn() ? await liveWatchFor(user, baseSave) : null;

  ctx.status = Status.OK;
  ctx.body = {
    error: 0,
    ...(watch && { io_watch: watch }),
    flags,
    ...pickKeys(filteredSave as Record<string, unknown>, PAGE_REPLY_KEYS),
    credits,
    ...(alliance && { alliancedata: alliance }),
    ...(powerups && { powerups }),
  };
};
