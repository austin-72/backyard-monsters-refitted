import { Save } from "../../database/models/save.model.js";
import { User } from "../../database/models/user.model.js";
import { BaseType } from "../../enums/Base.js";
import { postgres } from "../../server.js";
import { isMr3StructureWmid } from "../../services/maproom/v3/ioMr3.js";

/**
 * Where a request's Yard Planner slots live: `savetemplate` (the slots, [{ slotid, name, data, saved, from? }]) and
 * `baseid` (the key their earlier versions are kept under, plannerPrevious.ts). Changed in place, kept with
 * postgres.em.flush().
 */
export interface PlannerSlots {
  baseid: string;
  savetemplate: any[];
  /** The outpost being planned (baseid), when these are the shared outpost slots: a slot saved now records it. */
  from?: string;
  /** How many slots (0 to slots - 1): 10, or (admintester's #220) 3 for a Map Room 3 place's kind and level. */
  slots?: number;
  /** Kept somewhere postgres.em.flush() doesn't reach (#220's table): called after it. */
  persist?: () => Promise<void>;
}

/** The slots there are (0 to this - 1) for these slots. */
export const slotCount = (save: PlannerSlots) => save.slots ?? 10;

/** Keeps a change to these slots: the ORM's flush, then the slots' own store if they have one. */
export const keepSlots = async (save: PlannerSlots) => {
  await postgres.em.flush();
  if (save.persist) await save.persist();
};

/** (#220) How many layouts a player keeps for each kind and level of Map Room 3 place. */
export const MR3_LAYOUT_SLOTS = 3;

let mr3TableReady = false;
const ensureMr3LayoutTable = async () => {
  if (mr3TableReady) return;
  await postgres.em
    .getConnection()
    .execute(
      `CREATE TABLE IF NOT EXISTS bym.io_mr3_layouts (userid integer NOT NULL, kind integer NOT NULL, level integer NOT NULL, slots jsonb NOT NULL DEFAULT '[]'::jsonb, PRIMARY KEY (userid, kind, level))`,
    );
  mr3TableReady = true;
};

/**
 * Inferno-only (19 December, admintester's #220): a Map Room 3 place (resource outpost, stronghold or defender) has 3
 * layouts for its kind and level, the player's, shared by every place of that kind and level they hold (2 for level 50
 * defenders, say), kept in bym.io_mr3_layouts. A layout saved in one is placed in another by kind of building, nearest
 * first (the game does that for a slot saved elsewhere: from).
 */
const mr3Slots = async (userid: number, kind: number, level: number, from: string): Promise<PlannerSlots> => {
  await ensureMr3LayoutTable();
  const rows = await postgres.em
    .getConnection()
    .execute<{ slots: unknown }[]>(`SELECT slots FROM bym.io_mr3_layouts WHERE userid = ? AND kind = ? AND level = ?`, [userid, kind, level]);
  let slots: unknown = rows[0]?.slots;
  if (typeof slots === "string") {
    try {
      slots = JSON.parse(slots);
    } catch {
      slots = [];
    }
  }
  let current: any[] = Array.isArray(slots) ? slots : [];
  return {
    baseid: `m${userid}k${kind}l${level}`,
    from,
    slots: MR3_LAYOUT_SLOTS,
    get savetemplate() {
      return current;
    },
    set savetemplate(next: any[]) {
      current = Array.isArray(next) ? next.filter((t) => Number(t?.slotid) >= 0 && Number(t?.slotid) < MR3_LAYOUT_SLOTS) : [];
    },
    persist: async () => {
      await postgres.em
        .getConnection()
        .execute(
          `INSERT INTO bym.io_mr3_layouts (userid, kind, level, slots) VALUES (?, ?, ?, ?::jsonb) ON CONFLICT (userid, kind, level) DO UPDATE SET slots = EXCLUDED.slots`,
          [userid, kind, level, JSON.stringify(current)],
        );
    },
  };
};

/** The key the shared outpost slots' earlier versions are kept under (a baseid is digits only). */
export const outpostSlotsKey = (userid: number) => `o${userid}`;

/**
 * The slots a request is about. The main yard keeps its own 10 slots on the main save (as it always did). The
 * outposts (12 November) share 10 slots, kept on the player (user.outpost_layouts): a layout saved in one outpost can
 * be loaded in another. A layout records building ids, which differ from one outpost to the next, so each slot records
 * the outpost it was saved in (from) and the game places a slot from another outpost by kind of building, nearest
 * first, as Import does. The client sends the base it is planning; anything but one of the player's own outposts
 * means the main yard.
 */
export const plannerSave = async (user: User, baseid: unknown): Promise<PlannerSlots> => {
  const id = String(baseid ?? "").trim();
  if (/^\d+$/.test(id)) {
    const outpost = await postgres.em.findOne(Save, { baseid: id, type: BaseType.OUTPOST, saveuserid: user.userid });
    // (#220: a Map Room 3 place: the layouts of its kind and level)
    if (outpost && isMr3StructureWmid(Number(outpost.wmid))) {
      return mr3Slots(user.userid, Number(outpost.wmid), Math.max(0, Math.floor(Number(outpost.level) || 0)), id);
    }
    if (outpost) {
      // (21 December: not read with the player (user.model.ts, lazy): read here, or the first use's slots below would
      // replace the player's own)
      if (user.outpost_layouts === undefined) await postgres.em.populate(user, ["outpost_layouts"]);
      if (!Array.isArray(user.outpost_layouts)) {
        user.outpost_layouts = await firstOutpostSlots(user);
        await postgres.em.flush();
      }
      return {
        baseid: outpostSlotsKey(user.userid),
        from: id,
        get savetemplate() {
          return Array.isArray(user.outpost_layouts) ? user.outpost_layouts : [];
        },
        set savetemplate(slots: any[]) {
          user.outpost_layouts = slots;
        },
      };
    }
  }
  await postgres.em.populate(user, ["save"]);
  return mainSlots(user.save!);
};

const mainSlots = (save: Save): PlannerSlots => ({
  baseid: String(save.baseid ?? ""),
  get savetemplate() {
    return Array.isArray(save.savetemplate) ? save.savetemplate : [];
  },
  set savetemplate(slots: any[]) {
    save.savetemplate = slots;
  },
});

/**
 * The shared slots the first time they are used: what the player's outposts had in their own slots, the most
 * recently saved first, 10 at most; each keeps its slot when that is free, or takes the first free one.
 */
const firstOutpostSlots = async (user: User): Promise<any[]> => {
  const rows = await postgres.em
    .getConnection()
    .execute<{ baseid: string; savetemplate: unknown }[]>(`SELECT baseid, savetemplate FROM bym.save WHERE saveuserid = ? AND type = ?`, [
      user.userid,
      BaseType.OUTPOST,
    ]);
  const found: any[] = [];
  for (const row of rows) {
    let slots: unknown = row.savetemplate;
    if (typeof slots === "string") {
      try {
        slots = JSON.parse(slots);
      } catch {
        slots = [];
      }
    }
    for (const slot of Array.isArray(slots) ? slots : []) {
      if (slot && typeof slot === "object" && slot.data != null && slot.data !== "") found.push({ ...slot, from: String(row.baseid) });
    }
  }
  found.sort((a, b) => (Number(b.saved) || 0) - (Number(a.saved) || 0));
  const out: any[] = [];
  const taken = new Set<number>();
  for (const slot of found) {
    if (out.length >= 10) break;
    let at = Math.floor(Number(slot.slotid));
    if (!Number.isInteger(at) || at < 0 || at > 9 || taken.has(at)) {
      at = [...Array(10).keys()].find((n) => !taken.has(n)) ?? -1;
    }
    if (at < 0) break;
    taken.add(at);
    out.push({ ...slot, slotid: at });
  }
  return out.sort((a, b) => a.slotid - b.slotid);
};
