import type { JsonObject } from "../../types/JsonObject.js";

type Buildings = JsonObject | null | undefined;

/**
 * (2 December, from the base game: 7d304222) Whether saving `incoming` over `stored` would lower the yard's Under Hall
 * (its Town Hall). It never goes down a level, so a save that does came from a game whose yard wasn't loaded (an empty
 * yard, or the game's starting buildings).
 *
 * @param {Buildings} stored - The yard's buildings in the database
 * @param {Buildings} incoming - The buildings sent by the game, absent when the save leaves them alone
 * @returns {boolean} True when the stored Under Hall is higher than the incoming one, or the incoming has none
 */
export const lowersTownHall = (stored: Buildings, incoming: Buildings): boolean => {
  if (!incoming || typeof incoming !== "object") return false;

  const storedLevel = underHallLevel(stored);
  if (!storedLevel) return false;

  return underHallLevel(incoming) < storedLevel;
};

/** The yard's Under Hall level (building type 14, `t` as a number or a string), 0 without one. */
const underHallLevel = (buildings: Buildings): number => {
  if (!buildings || typeof buildings !== "object") return 0;
  let level = 0;
  for (const key in buildings) {
    const b = buildings[key] as { t?: unknown; l?: unknown } | null;
    if (b && typeof b === "object" && Number(b.t) === 14) level = Math.max(level, Number(b.l) || 0);
  }
  return level;
};
