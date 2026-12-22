import type { MonsterUpdate } from "../../controllers/base/save/handlers/monsterUpdateHandler.js";
import { Save } from "../../database/models/save.model.js";
import { postgres } from "../../server.js";
import { infernoOnlyConfig } from "../../config/InfernoOnlyConfig.js";
import { isMr3StructureWmid } from "../maproom/v3/ioMr3.js";
import { hatchedOnMap, storedQueue } from "./mapHatch.js";

/**
 * Applies MR2 cell roster updates for bases other than the player's own main yard —
 * their outposts and map cells, whose monsters move as they fling from them.
 *
 * The baseids come from the attacking client, so the lookup is scoped to saves the
 * caller owns.
 *
 * @param {MonsterUpdate[]} monsterupdates - Cell updates reported by the client
 * @param {number} saveuserid - The owner the updated saves must belong to
 */
export const updateMonsters = async (monsterupdates: MonsterUpdate[], saveuserid: number) => {
  // Fetch all bases that match the provided base IDs in one go
  const baseIds = monsterupdates.filter((update) => update?.baseid != null).map((update) => String(update.baseid));
  if (!baseIds.length) return;
  const saves = await postgres.em.find(
    Save,
    { baseid: { $in: baseIds }, saveuserid },
    { fields: ["baseid", "protected", "monsters", "wmid"] },
  );

  // Iterate over the saves and apply the updates
  for (const save of saves) {
    const monsterUpdate = monsterupdates.find(
      (update) => update?.baseid != null && String(update.baseid) === save.baseid
    );

    if (monsterUpdate) {
      save.protected = 0;
      // (Inferno-only, 19 December, the overnight hunt: written as sent, any monsters could be put into an outpost)
      // kind by kind never more than it houses now (its flung ones taken off); the rest of the update as sent
      if (infernoOnlyConfig.enabled) {
        const count = (n: unknown) => (Array.isArray(n) ? n.length : Math.max(0, Math.floor(Number(n) || 0)));
        const stored = ((save.monsters as { housed?: Record<string, unknown> } | null)?.housed ?? {}) as Record<string, unknown>;
        const sent = ((monsterUpdate.m as { housed?: Record<string, unknown> } | null)?.housed ?? {}) as Record<string, unknown>;
        // (21 December: a Map Room 2 outpost's queue is run on by the map (mapHatch.ts), its monsters flung with the
        // rest: they count as housed, and leave the queue. The stored queue was kept as it was: flung from the map,
        // they hatched again at the outpost's next load.)
        const map = isMr3StructureWmid(Number(save.wmid)) ? null : hatchedOnMap(save.monsters, monsterUpdate.m);
        const housed: Record<string, unknown> = {};
        for (const k of new Set([...Object.keys(stored), ...Object.keys(map?.hatched ?? {})])) {
          const keep = Math.min(count(stored[k]) + (map?.hatched[k] ?? 0), count(sent[k]));
          if (keep > 0) housed[k] = Array.isArray(stored[k]) && (stored[k] as unknown[]).length >= keep ? (stored[k] as unknown[]).slice(0, keep) : keep;
        }
        // (21 December, suggestion #227: the server hatches a stronghold's queue (mr3Hatch): its incubators, its
        // Control Station's queue and when they were caught up are the server's, kept; an attack doesn't change them,
        // and the game's copy is from before the attack, so it would hatch the attack's minutes again or lose some)
        const kept: Record<string, unknown> = {};
        const was = (save.monsters ?? {}) as Record<string, unknown>;
        if (Array.isArray(was.h)) Object.assign(kept, storedQueue(was), "space" in was ? { space: was.space } : {}, map?.queue ?? {});
        save.monsters = { ...(monsterUpdate.m as object), ...kept, housed } as unknown as Save["monsters"];
      } else {
        save.monsters = monsterUpdate.m;
      }
    }
  }
};
