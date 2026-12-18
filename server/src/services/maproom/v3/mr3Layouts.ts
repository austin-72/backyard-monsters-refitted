import { EnumYardType } from "../../../enums/EnumYardType.js";
import { OUTPOST_SAVES, STRUCTURE_SAVES } from "../../../config/MapRoom3Config.js";
import { devilify } from "../../../game-data/tribes/devil/devilify.js";
import { getDesign, type BuildingData, type Defenders } from "../../admin/designStore.js";
import type { SaveData } from "../../../types/EntityData.js";

/**
 * Inferno-only (17 December, the user's "add the ability for the admin to customize everything for mr3 as well"):
 * Map Room 3's yards as layouts the Designer can change, one per kind of place and level:
 *
 *   "o-<tribe>-<level>"  a tribe's outpost (tribe 0-3: Hellionnaire, Kozmodeus, Abaddonakki, Beelzenaut)
 *   "s-<level>"          a stronghold (also Moloch's strongholds: they keep the stronghold layout)
 *   "r-<level>"          a resource outpost
 *   "f-<level>"          a fortification (the defenders around strongholds and resource outposts)
 *
 * The levels are those Map Room 3 has layouts for (MapRoom3Config). Moloch's own tribe yards on Map Room 3 are Map Room
 * 2's Moloch bases (the Designer's Moloch tab), not one of these.
 *
 * mr3StockYard is the yard as tribeSaveV3 made it before (the original layout in Inferno buildings, its walls evened
 * out); mr3Yard puts the admin's layout (and monsters) on it, as tribeSaveV2 does for Map Room 2's tribes.
 */

export const MR3_TRIBE_NAMES = ["Hellionnaire", "Kozmodeus", "Abaddonakki", "Beelzenaut"];

export interface Mr3Layout {
  key: string;
  /** o: tribe outpost, s: stronghold, r: resource outpost, f: fortification */
  what: "o" | "s" | "r" | "f";
  tribe: number;
  level: number;
  name: string;
  /** The wmid its stored yards have (a tribe outpost its tribe's, else the structure's). */
  wmid: number;
}

const levelsOf = (saves: Record<number, unknown> | undefined) =>
  Object.keys(saves ?? {})
    .map(Number)
    .filter((n) => Number.isInteger(n))
    .sort((a, b) => a - b);

const build = (): Mr3Layout[] => {
  const out: Mr3Layout[] = [];
  for (let tribe = 0; tribe < 4; tribe++) {
    for (const level of levelsOf(OUTPOST_SAVES[tribe])) {
      out.push({ key: `o-${tribe}-${level}`, what: "o", tribe, level, name: `${MR3_TRIBE_NAMES[tribe]} outpost level ${level}`, wmid: tribe * 10 + 1 });
    }
  }
  const structures: [Mr3Layout["what"], EnumYardType, string][] = [
    ["s", EnumYardType.STRONGHOLD, "Stronghold"],
    ["r", EnumYardType.RESOURCE, "Resource outpost"],
    ["f", EnumYardType.FORTIFICATION, "Fortification"],
  ];
  for (const [what, type, label] of structures) {
    for (const level of levelsOf(STRUCTURE_SAVES[type])) {
      out.push({ key: `${what}-${level}`, what, tribe: -1, level, name: `${label} level ${level}`, wmid: type });
    }
  }
  return out;
};

let layouts: Mr3Layout[] | null = null;

/** Every Map Room 3 layout, in a fixed order (the Designer's drafts are numbered by it). */
export const mr3Layouts = (): Mr3Layout[] => (layouts ??= build());

export const mr3Layout = (key: string): Mr3Layout | null => mr3Layouts().find((l) => l.key === key) ?? null;

/** The layout of a place: its structure type (an outpost: a tribe's), its tribe and level; null where there is none. */
export const mr3LayoutKey = (structureType: number, tribeIndex: number, level: number): string | null => {
  const key =
    structureType === EnumYardType.OUTPOST ? `o-${tribeIndex}-${level}`
    : structureType === EnumYardType.STRONGHOLD ? `s-${level}`
    : structureType === EnumYardType.RESOURCE ? `r-${level}`
    : structureType === EnumYardType.FORTIFICATION ? `f-${level}`
    : "";
  return mr3Layout(key) ? key : null;
};

/** Bone walls (building 17). */
const WALL = 17;

const templateOf = (l: Mr3Layout): SaveData | undefined =>
  l.what === "o"
    ? OUTPOST_SAVES[l.tribe]?.[l.level]
    : STRUCTURE_SAVES[l.what === "s" ? EnumYardType.STRONGHOLD : l.what === "r" ? EnumYardType.RESOURCE : EnumYardType.FORTIFICATION]?.[l.level];

/**
 * The stock yard of a layout: the original Map Room 3 layout turned into Inferno buildings (devilify), its own copy,
 * with every wall at the yard's highest wall level and lone walls taken out (16 December, the critics': the original
 * layouts mix wall levels and leave single walls in the open). null when Map Room 3 has no layout for it.
 */
export const mr3StockYard = (key: string): (SaveData & { buildingdata: BuildingData }) | null => {
  const l = mr3Layout(key);
  const template = l ? templateOf(l) : undefined;
  if (!l || !template) return null;
  const save = devilify(template) as SaveData;
  const buildingdata = structuredClone((save as { buildingdata?: unknown }).buildingdata ?? {}) as BuildingData;
  const walls = Object.values(buildingdata).filter((b) => Number(b.t) === WALL);
  const top = Math.max(0, ...walls.map((b) => Number(b.l) || 0));
  const wallLevel = Math.min(5, top || Math.max(1, Math.ceil(l.level / 10)));
  for (const w of walls) w.l = wallLevel;
  // (a wall with nothing within 40 goes, again until none goes, so a pair left alone by the first pass goes too)
  for (let pass = 0; pass < 4; pass++) {
    const all = Object.entries(buildingdata);
    let gone = 0;
    for (const [id, w] of all) {
      if (Number(w.t) !== WALL) continue;
      const wx = Number(w.X);
      const wy = Number(w.Y);
      const near = all.filter(([k, b]) => k !== id && buildingdata[k] && Math.hypot(Number(b.X) - wx, Number(b.Y) - wy) <= 40).length;
      if (near < 2) {
        delete buildingdata[id];
        gone++;
      }
    }
    if (!gone) break;
  }
  return { ...save, buildingdata, monsters: structuredClone((save as { monsters?: unknown }).monsters ?? {}), academy: structuredClone((save as { academy?: unknown }).academy ?? {}) } as SaveData & { buildingdata: BuildingData };
};

/** The admin's layout of it (a fresh copy), or null for the stock one. */
export const mr3Design = (key: string): { buildingdata: BuildingData; defenders: Defenders | null } | null => {
  const d = getDesign("mr3", key);
  return d ? { buildingdata: structuredClone(d.buildingdata), defenders: d.defenders ? structuredClone(d.defenders) : null } : null;
};

/** The hearts of Map Room 3's structures: the Stronghold (138), the Resource Outpost (139), the Defender (140). */
const MR3_HEARTS = [138, 139, 140];

/**
 * (17 December, late, admintester's #159 and #168-#172: "this is the incorrect resource outpost building", "...
 * stronghold building": an Under Hall, or an Outpost's hall, where the Resource Outpost or the Stronghold should be.) The
 * Designer saved Map Room 3's layouts with the game's Under Hall in the heart's place (a yard in the Designer is a main
 * yard to the game, which gives it one): a structure's heart comes back from the stock layout, where the admin put it.
 */
export const mr3KeepHeart = (stock: BuildingData, design: BuildingData): BuildingData => {
  const heart = Object.entries(stock).find(([, b]) => MR3_HEARTS.includes(Number(b.t)));
  if (!heart) return design;
  const [, h] = heart;
  if (Object.values(design).some((b) => Number(b.t) === Number(h.t))) return design;
  const out = { ...design };
  // (in the hall's place: the Under Hall or Outpost hall the Designer put there; else where the stock heart stands)
  const at = Object.entries(out).find(([, b]) => Number(b.t) === 14 || Number(b.t) === 112);
  if (at) out[at[0]] = { ...at[1], t: h.t, l: h.l };
  else {
    // (the game takes building "0" for the yard's heart: what stood there moves to a new number)
    if (out["0"]) {
      const free = Math.max(0, ...Object.keys(out).map(Number).filter((n) => Number.isFinite(n))) + 1;
      out[String(free)] = { ...out["0"], id: free };
    }
    out["0"] = { ...h, id: 0 };
  }
  return out;
};

/** The yard a place of this layout is made as: the stock one with the admin's layout and monsters on it. */
export const mr3Yard = (key: string): (SaveData & { buildingdata: BuildingData }) | null => {
  const stock = mr3StockYard(key);
  if (!stock) return null;
  const design = mr3Design(key);
  if (!design) return stock;
  let out = { ...stock, buildingdata: mr3KeepHeart(stock.buildingdata, design.buildingdata), buildinghealthdata: {} } as SaveData & { buildingdata: BuildingData };
  if (design.defenders) out = { ...out, monsters: design.defenders.monsters, academy: design.defenders.academy } as typeof out;
  return out;
};

/** A Map Room 3 place's base id (15 digits starting with 3: generateBaseId with the map version). */
export const isMr3BaseId = (baseid: string | number | null | undefined) => {
  const text = String(baseid ?? "");
  return text.length === 15 && text.startsWith("3");
};
