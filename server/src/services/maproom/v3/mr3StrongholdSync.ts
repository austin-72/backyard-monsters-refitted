import { postgres, redis } from "../../../server.js";
import { Save } from "../../../database/models/save.model.js";
import { BaseType } from "../../../enums/Base.js";
import { EnumYardType } from "../../../enums/EnumYardType.js";
import { infernoOnlyConfig } from "../../../config/InfernoOnlyConfig.js";
import { ATTACK_TIMEOUT } from "../../base/isAttackActive.js";
import { getDesign, onDesignsChanged, type BuildingData } from "../../admin/designStore.js";
import { logger } from "../../../utils/logger.js";
import { isMr3BaseId, mr3LayoutKey, mr3Yard } from "./mr3Layouts.js";

/**
 * Inferno-only (21 December, the user's: "for any old strongholds, update them to the new design with the compounds").
 *
 * The strongholds already on Map Room 3 were made from the layout of their day: a player's keeps the buildings it was
 * taken with, a wild one stored the layout it was made with. When the Designer's stronghold layout ("s-<level>") is
 * saved, every stronghold of that level is rebuilt to it:
 *  - one a player holds: the new buildings, at full health, nothing repairing; its owner, its army (monsters, academy)
 *    and the rest of the save stay;
 *  - a wild one not yet attacked (damage 0): the new buildings and the layout's defenders, as a new one would be made.
 *    A wild one being worn down is left as it is (players' progress), as the Designer's "untouched only" Remake does;
 *  - none while it is being attacked: it is done at the next run.
 *
 * Which layout version a stronghold has is kept in the Redis hash mr3:shlayout (base id: the design's updatedAt). One
 * with no note yet whose buildings are the layout's (by type and level, wherever they stand: owners may move them) is
 * only noted. It runs when the designs are read (startup) and whenever one changes (onDesignsChanged), a few seconds
 * later, and again every hour for those skipped.
 */

const HASH = "mr3:shlayout";
const LEVELS = [30, 40, 50];

/** The buildings' types and levels, wherever they stand. */
const signature = (data: unknown): string => {
  if (!data || typeof data !== "object") return "";
  const n: Record<string, number> = {};
  for (const b of Object.values(data as BuildingData)) {
    if (!b || typeof b !== "object" || b.t === undefined) continue;
    const k = `${Number(b.t)}:${Math.max(1, Math.floor(Number(b.l)) || 1)}`;
    n[k] = (n[k] ?? 0) + 1;
  }
  return Object.keys(n)
    .sort()
    .map((k) => `${k}x${n[k]}`)
    .join(",");
};

/**
 * (21 December) A stronghold just taken with the layout of now: noted at once (takeoverCellMR3), not at the next hourly run.
 * Its new owner may have upgraded or sold a building in it by then: it no longer looked like the layout, and was
 * rebuilt to it, what they had built (and paid) gone.
 */
export const mr3NoteStronghold = async (save: Save): Promise<void> => {
  const key = mr3LayoutKey(EnumYardType.STRONGHOLD, -1, Number(save.level));
  const design = key ? getDesign("mr3", key) : null;
  const yard = key && design ? mr3Yard(key) : null;
  if (!design || !yard || signature(save.buildingdata) !== signature(yard.buildingdata)) return;
  await redis.send("HSET", [HASH, String(save.baseid), String(design.updatedAt || 0)]).catch(() => 0);
};

let running = false;

/** Rebuilds the strongholds whose layout is not the Designer's. How many were rebuilt. */
export const mr3SyncStrongholds = async (): Promise<number> => {
  if (!infernoOnlyConfig.enabled || running) return 0;
  running = true;
  let rebuilt = 0;
  try {
    const em = postgres.em.fork();
    const busySince = Math.floor(Date.now() / 1000) - ATTACK_TIMEOUT;
    for (const level of LEVELS) {
      const key = mr3LayoutKey(EnumYardType.STRONGHOLD, -1, level);
      const design = key ? getDesign("mr3", key) : null;
      if (!key || !design) continue;
      const version = String(design.updatedAt || 0);
      const yard = mr3Yard(key);
      if (!yard) continue;
      const want = signature(yard.buildingdata);
      const saves = (await em.find(Save, { wmid: EnumYardType.STRONGHOLD, level } as never)).filter((s) => isMr3BaseId(String(s.baseid)));
      for (const save of saves) {
        const baseid = String(save.baseid);
        if ((await redis.send("HGET", [HASH, baseid]).catch(() => null)) === version) continue;
        if (signature(save.buildingdata) === want) {
          await redis.send("HSET", [HASH, baseid, version]).catch(() => 0);
          continue;
        }
        if (save.attackid !== 0 && (Number(save.savetime) || 0) >= busySince) continue;
        const owned = save.type === BaseType.OUTPOST && Number(save.saveuserid) > 0;
        if (!owned && (save.type !== BaseType.TRIBE || Number(save.damage) > 0 || Number(save.destroyed) > 0)) continue;
        save.buildingdata = structuredClone(yard.buildingdata) as never;
        save.buildinghealthdata = {} as never;
        save.damage = 0;
        save.destroyed = 0;
        if (!owned) {
          save.monsters = structuredClone((yard as { monsters?: unknown }).monsters ?? {}) as never;
          save.academy = structuredClone((yard as { academy?: unknown }).academy ?? {}) as never;
        }
        await em.flush();
        await redis.send("HSET", [HASH, baseid, version]).catch(() => 0);
        await redis.send("ZREM", ["mr3:repairs", baseid]).catch(() => 0);
        rebuilt++;
        logger.info(`MR3 stronghold ${baseid} (level ${level}, ${owned ? `held by ${save.saveuserid}` : "wild"}) rebuilt to the layout of ${new Date(Number(version) * 1000).toISOString()}`);
      }
    }
  } catch (err) {
    logger.error(`MR3 stronghold layouts: ${err}`);
  } finally {
    running = false;
  }
  return rebuilt;
};

let timer: ReturnType<typeof setTimeout> | null = null;
let hourly: ReturnType<typeof setInterval> | null = null;

/** A run a few seconds after the designs are read or changed; and every hour, for those skipped (attacked then). */
onDesignsChanged(() => {
  if (!infernoOnlyConfig.enabled) return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    void mr3SyncStrongholds();
  }, 3000);
  hourly ??= setInterval(() => void mr3SyncStrongholds(), 3600_000);
});
