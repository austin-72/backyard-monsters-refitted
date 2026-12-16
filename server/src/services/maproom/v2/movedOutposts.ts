import { postgres } from "../../../server.js";

/**
 * Inferno-only (14 December, bug report #100 "Base ID … yard w OP bdg"): a wild monster yard's id is made from its map
 * cell (generateBaseId), and an outpost keeps the id of the wild yard it was taken from. A Short Hop (ioShop.useHop)
 * swaps the main yard and an outpost, so the outpost then stands on another cell under its old cell's id; once the main
 * yard moves on, that old cell is empty, getArea showed a wild yard there under the outpost's id, and attacking it loaded
 * the player's own outpost as a tribe's, which halted the game. 3 such outposts on 14 December, all one player's.
 *
 * The ids of the world's player yards (main or outpost) that stand on a cell other than the one their id names, read
 * at most once a minute per world. getArea shows such a cell as plain land, and the base load refuses a wild yard
 * load of one (baseLoad).
 */
const MAX_AGE_MS = 60_000;
const cache = new Map<string, { at: number; ids: Set<string> }>();

export const movedYardIds = async (worldid: string): Promise<Set<string>> => {
  const now = Date.now();
  const hit = cache.get(worldid);
  if (hit && now - hit.at < MAX_AGE_MS) return hit.ids;
  const rows = await postgres.em.getConnection().execute<{ baseid: string }[]>(
    `SELECT s.baseid FROM bym.save s JOIN bym.world_map_cell c ON c.baseid = s.baseid
      WHERE c.world_id = ? AND c.map_version = 2 AND s.type IN ('main', 'outpost') AND length(s.baseid) BETWEEN 14 AND 15
        AND s.baseid ~ '^[0-9]+$'
        AND (substr(s.baseid, length(s.baseid) - 5, 3)::int <> c.x OR right(s.baseid, 3)::int <> c.y)`,
    [worldid]
  );
  const ids = new Set(rows.map((r) => String(r.baseid)));
  cache.set(worldid, { at: now, ids });
  return ids;
};

/** Forgets the list (tests, and a move that makes one). */
export const forgetMovedYards = () => cache.clear();
