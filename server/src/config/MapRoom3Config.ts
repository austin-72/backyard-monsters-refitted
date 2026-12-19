import { EnumYardType } from "../enums/EnumYardType.js";
import type { SaveData } from "../types/EntityData.js";
import { strongholds } from "../game-data/tribes/v3/strongholds.js";
import { resources } from "../game-data/tribes/v3/resources.js";
import { defenders } from "../game-data/tribes/v3/defenders.js";
import { kozu } from "../game-data/tribes/v3/outposts/kozu.js";
import { legionnaire } from "../game-data/tribes/v3/outposts/legionnaire.js";
import { abunakki } from "../game-data/tribes/v3/outposts/abunakki.js";
import { dreadnaught } from "../game-data/tribes/v3/outposts/dreadnaught.js";

/**
 * The seed for cell generation. Changing this will produce a different cell layout.
 * @constant {string}
 */
export const CELL_SEED = "maproom3-cells";

/**
 * The scale factor for placement noise. This determines how clustered cells are.
 * Lower values = more scattered, higher values = larger clusters
 * @constant {number}
 */
export const PLACEMENT_NOISE_SCALE = 5;

/**
 * Threshold for placing cells. Only cells with placement noise above this value get cells.
 * Range: -1 to 1. Higher values = fewer cells, lower values = more cells
 * @constant {number}
 */
export const PLACEMENT_THRESHOLD = 0.45;

/**
 * Number of cells from the map edge where cells will not be placed.
 * @constant {number}
 */
export const CELL_EDGE = 1;

/**
 * Minimum altitude value for cells (corresponds to clover01.png)
 * @constant {number}
 */
export const MIN_CELL_ALTITUDE = 32;

/**
 * Maximum altitude value for cells (corresponds to spiky07.png)
 * @constant {number}
 */
export const MAX_CELL_ALTITUDE = 79;

/**
 * Seed for stronghold placement randomization
 * @constant {string}
 */
export const STRONGHOLD_SEED = "maproom3-strongholds";

/**
 * Grid size for stronghold placement. One stronghold per grid cell.
 * Smaller value = more strongholds. Higher value = fewer strongholds.
 * @constant {number}
 */
export const STRONGHOLD_GRID_SIZE = 18;

/**
 * Maximum random jitter for stronghold positions within their grid cell.
 * Adds randomness to break up the grid pattern while maintaining minimum spacing.
 * @constant {number}
 */
export const STRONGHOLD_JITTER = 8;

/**
 * Seed for resource outpost placement randomization
 * @constant {string}
 */
export const RESOURCE_SEED = "maproom3-resources-v2";

/**
 * Seed for tribe outpost placement randomization
 * @constant {string}
 */
export const TRIBE_OUTPOST_SEED = "maproom3-tribes";

/** Available levels per structure type. */
export const STRUCTURE_LEVELS: Record<number, number[]> = {
  [EnumYardType.STRONGHOLD]: [30, 40, 50],
  [EnumYardType.RESOURCE]: [10, 20, 30, 40, 50],
  [EnumYardType.OUTPOST]: [45, 50],
};

/** Attack range in cells for a player's main yard. */
// (Inferno-only, 17 December, the user's "Increase the range of everything by 1-2 cells": 12, the original's 10)
export const PLAYER_RANGE = 12;

/** Minimum hex distance required between any two player yards. */
export const MIN_PLAYER_DISTANCE = 7;

/** Attack range in cells per structure type and level. */
export const STRUCTURE_RANGE: Record<number, Record<number, number>> = {
  // (Inferno-only, 17 December, the user's "Increase the range of everything by 1-2 cells": the original's were
  // strongholds 10, 15, 20 and resource cells 2, 3, 4, 5, 6)
  // (18 December, the user's: strongholds 15, 20, 25 (were 12, 17, 22); resource outposts 4, 5, 6, 7, 8 (were 3, 4, 6, 7, 8))
  [EnumYardType.STRONGHOLD]: { 30: 15, 40: 20, 50: 25 },
  [EnumYardType.RESOURCE]: { 10: 4, 20: 5, 30: 6, 40: 7, 50: 8 },
};

/** Resource production rate in units per second per level (client displays as ×60/min). */
export const RESOURCE_PRODUCTION_RATES: Record<number, number> = {
  10: 1,
  20: 2,
  30: 5,
  40: 11,
  50: 23,
};

/** Additional resource storage capacity granted by a RESOURCE outpost per level. */
export const RESOURCE_CAPACITIES: Record<number, number> = {
  10: 175000,
  20: 350000,
  30: 750000,
  40: 2000000,
  50: 4000000,
};

/**
 * Monster speed bonus (%) granted by a STRONGHOLD per level, to its holder's attacks in its range (the attacker's
 * buff 12, the game's MonsterSpeedBuff). (18 December, the user's "Remove the tower damage bonus from strongholds -
 * defenders control this now": no longer to the towers of its holder's places attacked in its range;
 * DEFENDER_TOWER_BONUS does that. Then "Change stronghold monster damage bonus to now be monster speed bonus
 * 10/20/30%": speed, not damage.)
 */
export const STRONGHOLD_BONUSES: Record<number, number> = {
  30: 10,
  40: 20,
  50: 30,
};

/** Save data templates per structure type and level. */
export const STRUCTURE_SAVES: Record<number, Record<number, SaveData>> = {
  [EnumYardType.STRONGHOLD]: strongholds,
  [EnumYardType.RESOURCE]: resources,
  [EnumYardType.FORTIFICATION]: defenders,
};

/** Save data templates for tribe outposts, keyed by tribe index then level. */
export const OUTPOST_SAVES: Record<number, Record<number, SaveData>> = {
  0: legionnaire,
  1: kozu,
  2: abunakki,
  3: dreadnaught,
};

/** Time in milliseconds before a destroyed tribe outpost regenerates. (3 days) */
export const TRIBE_REGEN_TIME = 3 * 24 * 60 * 60 * 1000;

/**
 * Inferno-only (17 December, the user's "each one adds +100% defense to the outpost (towers do +100% more damage,
 * stacking up to +300%)"): each defender a player holds round a resource outpost or stronghold they hold adds this
 * much (%) to its towers' damage when it is attacked (three defenders: +300%). Sent with the attack's load
 * (io_mr3_defenders) and applied by the game (BaseBuffHandler: TowerDamageBuff). (It was a damage reduction for the
 * yard's buildings, 7% to 75% for one to six defenders, that the game never applied.)
 */
export const DEFENDER_TOWER_BONUS = 100;

/**
 * Inferno-only (19 December, the user's "25/50/75 it is": "Goal is 2.5x damage but to reward having all three more
 * than just one"): what the towers get (%) for 0, 1, 2 and 3 defenders: +25% for the first, +50% more for the second,
 * +75% more for the third (+150% in all, 2.5x). Replaces DEFENDER_TOWER_BONUS's flat +100% each (+300%, 4x). The game's
 * card says the same (MapRoom3CellMouseover.ioDefenseFor).
 */
export const DEFENDER_TOWER_BONUSES = [0, 25, 75, 150];
export const defenderTowerBonus = (defenders: number) => DEFENDER_TOWER_BONUSES[Math.max(0, Math.min(3, Math.floor(defenders) || 0))];

/**
 * Inferno-only (18 December, the user's "if you take the defenders around a stronghold or resource outpost you gain
 * additional damage bonus to that stronghold or resource outpost: 1 defender: +10%, 2: +20%, 3: +30%"): each defender
 * round an attacked resource outpost or stronghold that the attacker holds adds this much (%) to the attacker's
 * monsters' damage on that attack (the attacker's buff 5, the game's MonsterAttackDamageBuff).
 */
export const DEFENDER_ATTACK_BONUS = 10;

/**
 * Defender levels per parent structure type and level: one to each defender (three since 17 December, every other of
 * the six there were).
 */
export const DEFENDER_LEVELS = {
  [EnumYardType.PLAYER]: { 0: [5, 10, 15] },

  [EnumYardType.RESOURCE]: {
    10: [5, 10, 15],
    20: [10, 15, 20],
    30: [20, 25, 30],
    40: [30, 35, 40],
    50: [40, 45, 50],
  },

  [EnumYardType.STRONGHOLD]: {
    30: [20, 25, 30],
    40: [30, 35, 40],
    50: [40, 45, 50],
  },
};

/**
 * Inferno-only (15 December, the user's #20 and #21: resource cells add production and storage to the main yard). Per
 * resource cell held:
 * - each of bone, coal and sulfur an hour by its level, magma `magmaShare` of that;
 * - storage of each resource added to the main yard's by level;
 * - banked into the main yard when its owner loads it, for all the time since the last time.
 * (17 December, the user's own table: "every outpost should count in full. No hourly cap, keeps adding however long you
 * are away ... The only thing we should do differently is autobank should not exceed the storage limits of the player":
 * every cell counts in full, no cap on the rate, the time or the storage; what is banked fills the main yard up to its
 * storage and no further, ioMr3Bank. Before: 2,000-24,000 an hour, magma a quarter, the best 3 in full and the rest at
 * half, at most 100,000 an hour, 24 hours and 5,000,000 storage.)
 * services/maproom/v3/ioMr3.ts (ioMr3Bank); the game adds the storage (BASE.CalcResources, io_mr3).
 */
// (17 December, late, the user's "For MR3 outposts should follow the MR2 increase which I believe is 2x for
// coal/bone/sulfur and 4x for magma (verify this is the case) of default MR3" (Map Room 2's harvesters: InfernoOnlyConfig
// resourceMultiplier 2, magmaMultiplier 4) and "should follow the default MR3 time 2.5 (so a 4M increase becomes 10M)",
// then "What I meant was comparing to the original MR3, not our current settings": the original Map Room 3's resource
// cells (RESOURCE_PRODUCTION_RATES a second of each resource, RESOURCE_CAPACITIES above) are the default: bone, coal and
// sulfur twice the original's (7,200 / 14,400 / 36,000 / 79,200 / 165,600 an hour: the spreadsheet's numbers already),
// magma four times the original's (twice the bone, as before), storage two and a half times (4M becomes 10M).)
const MR3_RESOURCE_TIMES = 2;
const MR3_MAGMA_TIMES = 4;
const MR3_STORAGE_TIMES = 2.5;
const timesEach = (table: Record<number, number>, k: number) =>
  Object.fromEntries(Object.entries(table).map(([level, n]) => [level, Math.round(n * k)])) as Record<number, number>;

export const IO_MR3_ECONOMY = {
  /** Each of bone, coal and sulfur an hour, by level: 7,200 / 14,400 / 36,000 / 79,200 / 165,600. */
  perHour: timesEach(RESOURCE_PRODUCTION_RATES, 3600 * MR3_RESOURCE_TIMES),
  /** Magma, as a share of perHour: 2 (four times the original's, over the bone's two times). */
  magmaShare: MR3_MAGMA_TIMES / MR3_RESOURCE_TIMES,
  /** Extra storage of each resource, by level: 437,500 / 875,000 / 1,875,000 / 5,000,000 / 10,000,000. */
  storage: timesEach(RESOURCE_CAPACITIES, MR3_STORAGE_TIMES),
};

/** The damage (%) an attack must reach to take a Map Room 3 place over (baseSave's takeover test; told on the card). */
export const MR3_TAKEOVER_DAMAGE = 90;
