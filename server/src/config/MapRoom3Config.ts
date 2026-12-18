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
  [EnumYardType.STRONGHOLD]: { 30: 12, 40: 17, 50: 22 },
  [EnumYardType.RESOURCE]: { 10: 3, 20: 4, 30: 6, 40: 7, 50: 8 },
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

/** Monster and tower damage bonus (%) granted by a STRONGHOLD per level. */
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
export const IO_MR3_ECONOMY = {
  perHour: { 10: 7200, 20: 14400, 30: 36000, 40: 79200, 50: 165600 } as Record<number, number>,
  magmaShare: 2,
  storage: { 10: 250000, 20: 750000, 30: 1500000, 40: 4000000, 50: 8000000 } as Record<number, number>,
};

/** The damage (%) an attack must reach to take a Map Room 3 place over (baseSave's takeover test; told on the card). */
export const MR3_TAKEOVER_DAMAGE = 90;
