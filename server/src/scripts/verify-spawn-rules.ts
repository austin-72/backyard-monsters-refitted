import { MapRoom2, MapRoomCell, Terrain } from "../enums/MapRoom.js";
import { Tribe } from "../enums/Tribes.js";
import { infernoOnlyConfig } from "../config/InfernoOnlyConfig.js";
import { findFreeCell, mapDistance } from "../services/maproom/v2/findFreeCell.js";
import { generateNoise, getTerrainHeight } from "../services/maproom/v2/generateMap.js";
import { tribeForCell } from "../services/maproom/v2/tribeForCell.js";

/**
 * Checks where findFreeCell puts a new main yard (the spawn rules of 28 November), on made-up worlds, with no
 * database (a stand-in for the entity manager that hands back the made-up yards):
 *
 *   bun src/scripts/verify-spawn-rules.ts
 *
 *  - fewer than 20 players: anywhere (spread over the map), every spot land, a wild tribe's, not 0,0, not taken;
 *  - 20 players or more: every spot within 10 cells of a players' yard, and the spots around at most 10 of them;
 *  - 20 players or more, every cell near them taken: anywhere again.
 * Prints each check and exits 1 when one fails.
 */
const worldid = "00000000-0000-4000-8000-000000000528";
const world = { uuid: worldid } as never;
const noise = generateNoise(worldid);
const rules = infernoOnlyConfig.spawn;
let failed = 0;
const check = (name: string, ok: boolean, detail = "") => {
  if (!ok) failed++;
  console.log(`${name}: ${ok ? "ok" : "FAILED"} ${detail}`);
};

type Row = { x: number; y: number; uid: number; base_type: number };
const em = (rows: Row[]) => ({ find: async () => rows }) as never;

const land: [number, number][] = [];
for (let y = 0; y < MapRoom2.HEIGHT; y++)
  for (let x = 0; x < MapRoom2.WIDTH; x++)
    if (getTerrainHeight(noise, x, y) > Terrain.WATER3 && tribeForCell(worldid, x, y).tribe !== Tribe.MOLOCH) land.push([x, y]);

/** n players' main yards (and an outpost each) on land, picked at random. */
const yards = (n: number): Row[] => {
  const rows: Row[] = [];
  for (let i = 0; i < n; i++) {
    const [x, y] = land[Math.floor(Math.random() * land.length)];
    rows.push({ x, y, uid: 1000 + i, base_type: MapRoomCell.HOMECELL });
    const [ox, oy] = land[Math.floor(Math.random() * land.length)];
    rows.push({ x: ox, y: oy, uid: 1000 + i, base_type: MapRoomCell.OUTPOST });
  }
  return rows;
};

const good = (rows: Row[], c: { x: number; y: number; terrainHeight: number }) =>
  c.terrainHeight > Terrain.WATER3 &&
  getTerrainHeight(noise, c.x, c.y) === c.terrainHeight &&
  tribeForCell(worldid, c.x, c.y).tribe !== Tribe.MOLOCH &&
  !(c.x === 0 && c.y === 0) &&
  !rows.some((r) => r.x === c.x && r.y === c.y);

// PATH 1: 19 players
{
  const rows = yards(19);
  let bad = 0;
  let near = 0;
  for (let i = 0; i < 300; i++) {
    const c = await findFreeCell(world, em(rows));
    if (!good(rows, c)) bad++;
    if (rows.some((r) => mapDistance(c.x, c.y, r.x, r.y) <= rules.nearAnchor)) near++;
  }
  check("19 players: every spot land, a wild tribe's, not 0,0, not taken", bad === 0, `(${bad} bad of 300)`);
  // (38 yards' 21 x 21 squares are about a tenth of the map's land at most: random spots mostly fall outside them)
  check("19 players: spots anywhere on the map, not only near the players", near < 150, `(${near} of 300 within ${rules.nearAnchor} of a yard)`);
}

// PATH 2: 40 players
{
  const rows = yards(40);
  let bad = 0;
  let far = 0;
  const used = new Set<string>();
  for (let round = 0; round < 30; round++) {
    // (one findFreeCell call picks its anchors once: the spots of a call near at most `anchors` yards)
    const c = await findFreeCell(world, em(rows));
    if (!good(rows, c)) bad++;
    const anchor = rows.find((r) => mapDistance(c.x, c.y, r.x, r.y) <= rules.nearAnchor);
    if (!anchor) far++;
    else used.add(`${anchor.x},${anchor.y}`);
  }
  check("40 players: every spot land, a wild tribe's, not 0,0, not taken", bad === 0, `(${bad} bad of 30)`);
  check(`40 players: every spot within ${rules.nearAnchor} cells of a player's yard`, far === 0, `(${far} far of 30)`);
  check("40 players: the anchors differ from one newcomer to the next", used.size > 5, `(${used.size} different yards)`);
}

// PATH 2 with nothing free near anyone: PATH 1
{
  const rows = yards(20);
  const taken: Row[] = [];
  for (const r of rows)
    for (let dy = -rules.nearAnchor; dy <= rules.nearAnchor; dy++)
      for (let dx = -rules.nearAnchor; dx <= rules.nearAnchor; dx++) {
        const x = (((r.x + dx) % MapRoom2.WIDTH) + MapRoom2.WIDTH) % MapRoom2.WIDTH;
        const y = (((r.y + dy) % MapRoom2.HEIGHT) + MapRoom2.HEIGHT) % MapRoom2.HEIGHT;
        if (dx || dy) taken.push({ x, y, uid: 0, base_type: 0 });
      }
  const all = rows.concat(taken);
  const c = await findFreeCell(world, em(all));
  check("20 players, every cell near them taken: a spot anywhere else", good(all, c), `(${c.x}, ${c.y})`);
}

console.log(failed ? `${failed} FAILED` : "all ok");
process.exit(failed ? 1 : 0);
